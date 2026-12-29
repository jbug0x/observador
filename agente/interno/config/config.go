// Package config lê o agente.yaml. As opções estão em docs/configuracao.md.
package config

import (
	"bytes"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"go.yaml.in/yaml/v3"

	"github.com/jbug0x/observador/agente/interno/eventos"
)

type arquivo struct {
	Servidor     string            `yaml:"servidor"`
	ArquivoToken string            `yaml:"arquivo_token"`
	ArquivoCA    string            `yaml:"arquivo_ca"`
	Perfil       string            `yaml:"perfil"`
	Incluir      []eventos.Seletor `yaml:"incluir"`
	Ignorar      []eventos.Seletor `yaml:"ignorar"`
	Servicos     []string          `yaml:"servicos"`
}

// Config já vem conferida e pronta para uso.
type Config struct {
	Servidor     *url.URL
	ArquivoToken string
	ArquivoCA    string
	Perfil       string
	Seletores    []eventos.Seletor
	Servicos     []string
	// Pasta guarda o estado e o log do agente: a mesma do agente.yaml.
	Pasta string
}

// Ler abre e confere o arquivo.
func Ler(caminho string) (*Config, error) {
	conteudo, err := os.ReadFile(caminho)
	if err != nil {
		return nil, err
	}
	var a arquivo
	leitor := yaml.NewDecoder(bytes.NewReader(conteudo))
	leitor.KnownFields(true) // erro de digitação não pode passar em silêncio
	if err := leitor.Decode(&a); err != nil {
		return nil, fmt.Errorf("%s: %w", caminho, err)
	}

	endereco, err := url.Parse(a.Servidor)
	if err != nil || endereco.Host == "" {
		return nil, fmt.Errorf("servidor inválido: %q", a.Servidor)
	}
	switch {
	case endereco.Scheme == "https":
		if a.ArquivoCA == "" {
			return nil, errors.New("arquivo_ca é obrigatório com https")
		}
	case endereco.Scheme == "http" && local(endereco.Hostname()):
		// Só para desenvolvimento: os dados não saem desta máquina.
	default:
		return nil, errors.New("o servidor deve usar https")
	}
	if a.ArquivoToken == "" {
		return nil, errors.New("arquivo_token é obrigatório")
	}
	for _, s := range append(append([]eventos.Seletor{}, a.Incluir...), a.Ignorar...) {
		if s.Canal == "" || s.Provedor == "" || s.ID < 0 || s.ID > 65535 {
			return nil, fmt.Errorf("evento incompleto em incluir ou ignorar: %+v", s)
		}
	}

	base, servicos, err := eventos.Perfil(a.Perfil)
	if err != nil {
		return nil, err
	}
	absoluto, err := filepath.Abs(caminho)
	if err != nil {
		return nil, err
	}
	return &Config{
		Servidor:     endereco,
		ArquivoToken: a.ArquivoToken,
		ArquivoCA:    a.ArquivoCA,
		Perfil:       a.Perfil,
		Seletores:    eventos.Ajustar(base, a.Incluir, a.Ignorar),
		Servicos:     append(servicos, a.Servicos...),
		Pasta:        filepath.Dir(absoluto),
	}, nil
}

func local(host string) bool { return host == "localhost" || host == "127.0.0.1" || host == "::1" }

var formatoToken = regexp.MustCompile(`^obs_[\w-]{43}$`)

// Token é lido a cada uso, para uma troca valer sem reiniciar o serviço.
func (c *Config) Token() (string, error) {
	conteudo, err := os.ReadFile(c.ArquivoToken)
	if err != nil {
		return "", err
	}
	token := strings.TrimSpace(strings.TrimPrefix(string(conteudo), "\ufeff"))
	if !formatoToken.MatchString(token) {
		return "", fmt.Errorf("o conteúdo de %s não é um token do Observador", c.ArquivoToken)
	}
	return token, nil
}
