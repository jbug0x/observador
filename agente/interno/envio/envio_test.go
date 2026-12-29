package envio

import (
	"compress/gzip"
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func cliente(t *testing.T, s *httptest.Server, der []byte) *Cliente {
	t.Helper()
	ca := filepath.Join(t.TempDir(), "ca.cer")
	if err := os.WriteFile(ca, der, 0o600); err != nil {
		t.Fatal(err)
	}
	base, _ := url.Parse(s.URL)
	c, err := Novo(base, ca, func() (string, error) { return "obs_teste", nil })
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func servidor(t *testing.T, h http.HandlerFunc) (*httptest.Server, *Cliente) {
	t.Helper()
	s := httptest.NewTLSServer(h)
	t.Cleanup(s.Close)
	return s, cliente(t, s, s.Certificate().Raw)
}

func TestEnviaComprimidoEAutenticado(t *testing.T) {
	_, c := servidor(t, func(w http.ResponseWriter, r *http.Request) {
		z, err := gzip.NewReader(r.Body)
		if err != nil {
			t.Error(err)
			return
		}
		corpo, _ := io.ReadAll(z)
		if r.URL.Path != rotaEventos || r.Header.Get("Authorization") != "Bearer obs_teste" || !strings.Contains(string(corpo), `"eventos":[1]`) {
			t.Errorf("%s %s", r.URL, corpo)
		}
		io.WriteString(w, `{"gravados":1,"repetidos":0,"rejeitados":[]}`)
	})
	if r, err := c.Eventos(context.Background(), []int{1}); err != nil || r.Gravados != 1 {
		t.Error(r, err)
	}
}

func TestRecusaCertificadoDeOutroNome(t *testing.T) {
	_, c := servidor(t, func(http.ResponseWriter, *http.Request) { t.Error("não deveria chegar aqui") })
	c.base.Host = strings.Replace(c.base.Host, "127.0.0.1", "localhost", 1) // nome fora do certificado
	if err := c.Sinal(context.Background(), 1); err == nil {
		t.Error("aceitou certificado de outro nome")
	}
}

func TestNaoSegueRedirecionamento(t *testing.T) {
	_, c := servidor(t, func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/outro" {
			t.Error("levou o token a outro endereço")
		}
		http.Redirect(w, r, "/outro", http.StatusTemporaryRedirect)
	})
	var e *Erro
	if err := c.Sinal(context.Background(), 1); !errors.As(err, &e) || e.Status != 307 {
		t.Error(err)
	}
}

func TestRespostaEstranhaNaoConfirma(t *testing.T) {
	_, c := servidor(t, func(w http.ResponseWriter, _ *http.Request) { io.WriteString(w, "<html>outro site</html>") })
	if _, err := c.Eventos(context.Background(), []int{1}); err == nil {
		t.Error("tomou outro site como confirmação")
	}
}

func TestRetryAfter(t *testing.T) {
	_, c := servidor(t, func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Retry-After", "7")
		w.WriteHeader(429)
		io.WriteString(w, `{"erro":"devagar"}`)
	})
	var e *Erro
	if err := c.Sinal(context.Background(), 1); !errors.As(err, &e) || e.Esperar != 7*time.Second || e.Mensagem != "devagar" {
		t.Error(err)
	}
}
