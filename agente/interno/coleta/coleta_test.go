package coleta

import (
	"context"
	"errors"
	"fmt"
	"path/filepath"
	"slices"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jbug0x/observador/agente/interno/envio"
	"github.com/jbug0x/observador/agente/interno/estado"
	"github.com/jbug0x/observador/agente/interno/eventos"
	"github.com/jbug0x/observador/agente/interno/logwin"
	"github.com/jbug0x/observador/agente/interno/saude"
)

var rapido = Ritmo{Consulta: time.Millisecond, EntreLotes: 0, Sinal: 5 * time.Millisecond, Pulso: time.Millisecond, Nova: time.Millisecond,
	MaximaNova: 2 * time.Millisecond, Longa: 2 * time.Millisecond, AvancoSemNada: 5 * time.Millisecond}

// logFalso simula um canal com registros de "antigo" até "recente".
type logFalso struct {
	antigo, recente uint64
	id              func(uint64) int
}

type fonteFalsa struct {
	l       *logFalso
	proximo uint64
}

func (l *logFalso) Assinar(_, _ string, depoisDe uint64) (Fonte, error) {
	if depoisDe == 0 {
		return &fonteFalsa{l, l.antigo}, nil
	}
	if depoisDe < l.antigo || depoisDe > l.recente {
		return nil, logwin.ErrLacuna
	}
	return &fonteFalsa{l, depoisDe + 1}, nil
}
func (l *logFalso) Info(string) (logwin.Info, error) {
	return logwin.Info{Modo: "circular", MaisAntigo: l.antigo, MaisRecente: l.recente}, nil
}
func (l *logFalso) InstanteMaisAntigo(string) (time.Time, error) { return time.Now(), nil }

func (f *fonteFalsa) Fechar() {}
func (f *fonteFalsa) Proximos(maximo int) ([]string, error) {
	var textos []string
	for ; f.proximo <= f.l.recente && len(textos) < maximo; f.proximo++ {
		id := f.l.id(f.proximo)
		if id == 0 {
			continue // o filtro do Windows não entregaria
		}
		textos = append(textos, fmt.Sprintf(`<Event><System><Provider Name="P"/><EventID>%d</EventID>`+
			`<TimeCreated SystemTime="2026-01-15T12:00:00Z"/><EventRecordID>%d</EventRecordID><Channel>System</Channel></System></Event>`, id, f.proximo))
	}
	return textos, nil
}

// servidorFalso guarda registros únicos, como o banco.
type servidorFalso struct {
	mu        sync.Mutex
	registros []uint64
	sinais    []sinal
	responder func(chamada, tamanho int) error
	chamadas  int
	pulsos    atomic.Int64
}

func (s *servidorFalso) Eventos(_ context.Context, corpo any) (envio.Resultado, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	lote := corpo.([]eventos.Evento)
	s.chamadas++
	if s.responder != nil {
		if err := s.responder(s.chamadas, len(lote)); err != nil {
			return envio.Resultado{}, err
		}
	}
	for _, e := range lote {
		if !slices.Contains(s.registros, e.Registro) {
			s.registros = append(s.registros, e.Registro)
		}
	}
	return envio.Resultado{Gravados: len(lote)}, nil
}
func (s *servidorFalso) Pulso(context.Context, any) error {
	s.pulsos.Add(1)
	return errors.New("sem rede") // uma falha aqui não pode atrapalhar o resto
}

func (s *servidorFalso) Sinal(_ context.Context, corpo any) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.sinais = append(s.sinais, corpo.(sinal))
	return nil
}

func rodar(t *testing.T, l Logs, s *servidorFalso, e *estado.Estado, ate func() bool) {
	t.Helper()
	ctx, cancelar := context.WithCancel(context.Background())
	c := &Coletor{Seletores: []eventos.Seletor{{Canal: "System", Provedor: "P", ID: 1}}, Logs: l, Destino: s,
		Estado: e, Medir: func() saude.Saude { return saude.Saude{} }, Pulsar: func() saude.Pulso { return saude.Pulso{} }, Ritmo: rapido}
	fim := make(chan struct{})
	go func() { c.Executar(ctx); close(fim) }()
	limite := time.Now().Add(5 * time.Second)
	for {
		s.mu.Lock()
		pronto := ate()
		s.mu.Unlock()
		if pronto {
			break
		}
		if time.Now().After(limite) {
			cancelar()
			t.Fatal("não terminou a tempo")
		}
		time.Sleep(time.Millisecond)
	}
	cancelar()
	<-fim
}

func novoEstado(t *testing.T) *estado.Estado {
	t.Helper()
	e, err := estado.Abrir(filepath.Join(t.TempDir(), "estado.json"))
	if err != nil {
		t.Fatal(err)
	}
	return e
}

func todos(uint64) int { return 1 }

func TestInsisteENaoPerdeComServidorInstavel(t *testing.T) {
	s := &servidorFalso{responder: func(chamada, _ int) error {
		switch chamada % 4 {
		case 1:
			return errors.New("conexão recusada")
		case 2:
			return &envio.Erro{Status: 503}
		case 3:
			return &envio.Erro{Status: 401}
		}
		return nil
	}}
	e := novoEstado(t)
	rodar(t, &logFalso{1, 1200, todos}, s, e, func() bool { return len(s.registros) == 1200 })
	if !slices.IsSorted(s.registros) {
		t.Error("fora de ordem")
	}
}

func TestNaoAvancaSemConfirmacao(t *testing.T) {
	s := &servidorFalso{responder: func(int, int) error { return errors.New("fora do ar") }}
	e := novoEstado(t)
	rodar(t, &logFalso{1, 10, todos}, s, e, func() bool { return s.chamadas > 3 })
	if p := e.Posicao("System"); p.Registro != 0 {
		t.Errorf("avançou para %d sem confirmação", p.Registro)
	}
}

func TestDivideLoteGrandeEDescartaSoOImpossivel(t *testing.T) {
	s := &servidorFalso{responder: func(_, tamanho int) error {
		if tamanho > 100 {
			return &envio.Erro{Status: 413}
		}
		return nil
	}}
	rodar(t, &logFalso{1, 500, todos}, s, novoEstado(t), func() bool { return len(s.registros) == 500 })
}

func TestLacunaEhAvisadaEALeituraRecomeca(t *testing.T) {
	s := &servidorFalso{}
	e := novoEstado(t)
	if err := e.Avancar("System", estado.Posicao{Registro: 5, Instante: time.Now().Add(-time.Hour)}); err != nil {
		t.Fatal(err)
	}
	avisou := func() bool {
		return slices.ContainsFunc(s.sinais, func(x sinal) bool { return len(x.Lacunas) == 1 })
	}
	rodar(t, &logFalso{100, 110, todos}, s, e, func() bool { return len(s.registros) == 11 && avisou() })
}

func TestAvancaPorEventosSemInteresse(t *testing.T) {
	s := &servidorFalso{}
	e := novoEstado(t)
	so3 := func(r uint64) int {
		if r == 3 {
			return 1
		}
		return 0
	}
	rodar(t, &logFalso{1, 900, so3}, s, e, func() bool { return e.Posicao("System").Registro == 900 })
	if !slices.Equal(s.registros, []uint64{3}) {
		t.Error(s.registros)
	}
}

type semAcesso struct{ logFalso }

func (*semAcesso) Assinar(_, _ string, _ uint64) (Fonte, error) {
	return nil, errors.New("acesso negado")
}

func TestPulsoSegueMesmoComFalha(t *testing.T) {
	s := &servidorFalso{}
	rodar(t, &logFalso{1, 1, func(uint64) int { return 1 }}, s, novoEstado(t), func() bool {
		return s.pulsos.Load() > 2 && len(s.registros) == 1
	})
}

func TestFalhaDeLeituraApareceNoSinal(t *testing.T) {
	s := &servidorFalso{}
	rodar(t, &semAcesso{}, s, novoEstado(t), func() bool {
		return slices.ContainsFunc(s.sinais, func(x sinal) bool {
			return x.Canais[0].Problema != nil && *x.Canais[0].Problema == "acesso negado"
		})
	})
}
