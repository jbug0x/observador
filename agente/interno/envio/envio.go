// Package envio fala com o servidor. Só envia: nada na resposta vira comando.
package envio

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"time"
)

const (
	rotaEventos    = "/api/v1/agente/eventos"
	rotaSinal      = "/api/v1/agente/sinal"
	rotaPulso      = "/api/v1/agente/pulso"
	maximoResposta = 1 << 20
	esperaMaxima   = time.Hour
)

// Erro é uma resposta diferente de 200.
type Erro struct {
	Status   int
	Mensagem string
	Esperar  time.Duration // Retry-After
}

func (e *Erro) Error() string {
	return fmt.Sprintf("o servidor respondeu %d: %s", e.Status, e.Mensagem)
}

// Rejeitado é um evento que o servidor não quis guardar.
type Rejeitado struct {
	Posicao int    `json:"posicao"`
	Motivo  string `json:"motivo"`
}

// Resultado é a confirmação de um lote.
type Resultado struct {
	Gravados   int         `json:"gravados"`
	Repetidos  int         `json:"repetidos"`
	Rejeitados []Rejeitado `json:"rejeitados"`
}

// Cliente envia dados autenticados pelo token.
type Cliente struct {
	base  *url.URL
	token func() (string, error)
	http  *http.Client
}

// Novo prepara o cliente. Com arquivoCA, confia somente naquela autoridade.
func Novo(base *url.URL, arquivoCA string, token func() (string, error)) (*Cliente, error) {
	transporte := &http.Transport{
		Proxy:               nil, // o destino é da rede interna
		TLSHandshakeTimeout: 10 * time.Second,
		IdleConnTimeout:     90 * time.Second,
		MaxIdleConns:        4,
	}
	if arquivoCA != "" {
		certificado, err := os.ReadFile(arquivoCA)
		if err != nil {
			return nil, err
		}
		confiaveis := x509.NewCertPool()
		if !confiaveis.AppendCertsFromPEM(certificado) {
			// O Windows costuma exportar em DER.
			unico, err := x509.ParseCertificate(certificado)
			if err != nil {
				return nil, fmt.Errorf("%s não contém um certificado válido", arquivoCA)
			}
			confiaveis.AddCert(unico)
		}
		transporte.TLSClientConfig = &tls.Config{RootCAs: confiaveis, MinVersion: tls.VersionTLS12}
	}
	return &Cliente{base: base, token: token, http: &http.Client{
		Transport: transporte,
		Timeout:   time.Minute,
		// Seguir um redirecionamento poderia levar o token a outro endereço.
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}, nil
}

// Eventos envia um lote. Sem erro, o servidor gravou.
func (c *Cliente) Eventos(ctx context.Context, lote any) (Resultado, error) {
	var r Resultado
	err := c.enviar(ctx, rotaEventos, map[string]any{"eventos": lote}, &r)
	return r, err
}

// Sinal envia o sinal de vida.
func (c *Cliente) Sinal(ctx context.Context, sinal any) error {
	return c.enviar(ctx, rotaSinal, sinal, &struct{}{})
}

// Pulso envia só processador e memória, para a tela ao vivo. Perder um não faz falta.
func (c *Cliente) Pulso(ctx context.Context, pulso any) error {
	ctx, cancelar := context.WithTimeout(ctx, 5*time.Second)
	defer cancelar()
	return c.enviar(ctx, rotaPulso, pulso, &struct{}{})
}

func (c *Cliente) enviar(ctx context.Context, rota string, corpo, resposta any) error {
	token, err := c.token()
	if err != nil {
		return err
	}
	var buf bytes.Buffer
	compressor := gzip.NewWriter(&buf)
	if err := json.NewEncoder(compressor).Encode(corpo); err != nil {
		return err
	}
	if err := compressor.Close(); err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.base.JoinPath(rota).String(), &buf)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Content-Encoding", "gzip")

	res, err := c.http.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	conteudo, err := io.ReadAll(io.LimitReader(res.Body, maximoResposta))
	if err != nil {
		return err
	}
	if res.StatusCode != http.StatusOK {
		falha := &Erro{Status: res.StatusCode}
		var detalhe struct {
			Erro string `json:"erro"`
		}
		if json.Unmarshal(conteudo, &detalhe) == nil {
			falha.Mensagem = detalhe.Erro
		}
		if s, err := strconv.Atoi(res.Header.Get("Retry-After")); err == nil && s > 0 {
			falha.Esperar = min(time.Duration(s)*time.Second, esperaMaxima)
		}
		return falha
	}
	// Um 200 que não é do Observador (outro site no mesmo endereço) não confirma nada.
	if err := json.Unmarshal(conteudo, resposta); err != nil {
		return fmt.Errorf("resposta inesperada do servidor: %w", err)
	}
	return nil
}
