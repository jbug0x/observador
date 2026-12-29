package config

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func gravar(t *testing.T, texto string) string {
	t.Helper()
	caminho := filepath.Join(t.TempDir(), "agente.yaml")
	if err := os.WriteFile(caminho, []byte(texto), 0o600); err != nil {
		t.Fatal(err)
	}
	return caminho
}

func TestLer(t *testing.T) {
	c, err := Ler(gravar(t, "servidor: https://observador.exemplo.local\narquivo_token: t\narquivo_ca: ca.crt\nperfil: basico\nincluir: []\nservicos: [Spooler]\n"))
	if err != nil {
		t.Fatal(err)
	}
	if len(c.Seletores) == 0 || c.Servicos[len(c.Servicos)-1] != "Spooler" {
		t.Errorf("%+v", c)
	}
}

func TestLerRecusa(t *testing.T) {
	casos := map[string]string{
		"http na rede":       "servidor: http://observador.exemplo.local\narquivo_token: t\nperfil: basico",
		"https sem CA":       "servidor: https://observador.exemplo.local\narquivo_token: t\nperfil: basico",
		"opção desconhecida": "servidor: http://localhost\narquivo_token: t\nperfil: basico\nignorra: []",
		"perfil inexistente": "servidor: http://localhost\narquivo_token: t\nperfil: outro",
		"sem token":          "servidor: http://localhost\nperfil: basico",
		"evento incompleto":  "servidor: http://localhost\narquivo_token: t\nperfil: basico\nignorar: [{id: 1}]",
	}
	for nome, texto := range casos {
		if _, err := Ler(gravar(t, texto)); err == nil {
			t.Errorf("%s: deveria recusar", nome)
		}
	}
}

func TestToken(t *testing.T) {
	valido := "obs_" + strings.Repeat("a", 43)
	c := Config{ArquivoToken: gravar(t, "\ufeff"+valido+"\r\n")}
	if token, err := c.Token(); err != nil || token != valido {
		t.Error(token, err)
	}
	c.ArquivoToken = gravar(t, "segredo-errado")
	if _, err := c.Token(); err == nil || strings.Contains(err.Error(), "segredo-errado") {
		t.Errorf("deveria recusar sem mostrar o conteúdo: %v", err)
	}
}
