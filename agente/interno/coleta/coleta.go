// Package coleta lê cada canal, envia ao servidor e só avança depois da confirmação.
package coleta

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"sync"
	"time"

	"github.com/jbug0x/observador/agente/interno/envio"
	"github.com/jbug0x/observador/agente/interno/estado"
	"github.com/jbug0x/observador/agente/interno/eventos"
	"github.com/jbug0x/observador/agente/interno/logwin"
	"github.com/jbug0x/observador/agente/interno/saude"
)

// Fonte é uma leitura aberta de um canal.
type Fonte interface {
	Proximos(maximo int) ([]string, error)
	Fechar()
}

// Logs é o acesso aos logs do Windows, trocado nos testes.
type Logs interface {
	Assinar(canal, consulta string, depoisDe uint64) (Fonte, error)
	Info(canal string) (logwin.Info, error)
	InstanteMaisAntigo(canal string) (time.Time, error)
}

// Destino é o servidor do Observador.
type Destino interface {
	Eventos(ctx context.Context, lote any) (envio.Resultado, error)
	Sinal(ctx context.Context, sinal any) error
	Pulso(ctx context.Context, pulso any) error
}

// Ritmo reúne os tempos, reduzidos nos testes.
type Ritmo struct {
	Consulta      time.Duration // espera quando não há eventos novos
	EntreLotes    time.Duration // folga para não pesar no servidor observado
	Sinal         time.Duration
	Pulso         time.Duration // processador e memória, para a tela ao vivo
	Nova          time.Duration // primeira nova tentativa
	MaximaNova    time.Duration
	Longa         time.Duration // erros que dependem de alguém agir
	AvancoSemNada time.Duration
}

// Padrao são os tempos de produção.
var Padrao = Ritmo{
	Consulta:      500 * time.Millisecond,
	EntreLotes:    300 * time.Millisecond,
	Sinal:         time.Minute,
	Pulso:         time.Second,
	Nova:          time.Second,
	MaximaNova:    time.Minute,
	Longa:         5 * time.Minute,
	AvancoSemNada: time.Minute,
}

const porLote = 500

// Coletor junta as partes do agente.
type Coletor struct {
	Versao    string
	Perfil    string
	Seletores []eventos.Seletor
	Logs      Logs
	Destino   Destino
	Estado    *estado.Estado
	Medir     func() saude.Saude
	Pulsar    func() saude.Pulso
	Ritmo     Ritmo

	mu     sync.Mutex
	falhas map[string]string // última falha de leitura de cada canal
}

// Executar roda até o contexto ser cancelado.
func (c *Coletor) Executar(ctx context.Context) {
	c.falhas = map[string]string{}
	canais := eventos.PorCanal(c.Seletores)
	var grupo sync.WaitGroup
	for canal, lista := range canais {
		grupo.Go(func() { c.acompanhar(ctx, canal, lista) })
	}
	grupo.Go(func() { c.sinalizar(ctx, canais) })
	grupo.Go(func() { c.pulsar(ctx) })
	grupo.Wait()
}

func dormir(ctx context.Context, d time.Duration) {
	select {
	case <-ctx.Done():
	case <-time.After(d):
	}
}

func (c *Coletor) anotar(canal string, err error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if err == nil {
		delete(c.falhas, canal)
	} else {
		c.falhas[canal] = err.Error()
	}
}

func (c *Coletor) acompanhar(ctx context.Context, canal string, lista []eventos.Seletor) {
	espera := c.Ritmo.Nova
	for ctx.Err() == nil {
		inicio := time.Now()
		err := c.ler(ctx, canal, lista)
		if ctx.Err() != nil {
			return
		}
		if errors.Is(err, logwin.ErrLacuna) {
			if err = c.registrarLacuna(canal); err == nil {
				continue
			}
		}
		c.anotar(canal, err)
		slog.Error("falha ao ler o canal", "canal", canal, "erro", err)
		if time.Since(inicio) > c.Ritmo.MaximaNova {
			espera = c.Ritmo.Nova // vinha funcionando
		}
		dormir(ctx, espera)
		espera = min(espera*2, c.Ritmo.MaximaNova)
	}
}

func (c *Coletor) registrarLacuna(canal string) error {
	fim, err := c.Logs.InstanteMaisAntigo(canal)
	if err != nil {
		return err
	}
	inicio := c.Estado.Posicao(canal).Instante
	if fim.Before(inicio) {
		fim = inicio
	}
	slog.Warn("eventos perdidos: o log foi apagado ou sobrescrito antes da leitura", "canal", canal, "inicio", inicio, "fim", fim)
	return c.Estado.RegistrarLacuna(estado.Lacuna{Canal: canal, Inicio: inicio, Fim: fim})
}

func (c *Coletor) ler(ctx context.Context, canal string, lista []eventos.Seletor) error {
	fonte, err := c.Logs.Assinar(canal, eventos.Consulta(canal, lista), c.Estado.Posicao(canal).Registro)
	if err != nil {
		return err
	}
	defer fonte.Fechar()

	// Em canal com poucos eventos de interesse, a posição ficaria parada em um registro antigo,
	// que um dia seria sobrescrito e pareceria perda. Por isso ela avança também sem eventos, até
	// um ponto visto há algum tempo, com folga para o Windows ter entregado tudo o que veio antes.
	var visto estado.Posicao
	var logins eventos.Logins
	for ctx.Err() == nil {
		textos, err := fonte.Proximos(porLote)
		if err != nil {
			return err
		}
		c.anotar(canal, nil)

		if len(textos) == 0 {
			atual := c.Estado.Posicao(canal)
			if visto.Registro == 0 || time.Since(visto.Instante) >= c.Ritmo.AvancoSemNada {
				if visto.Registro > atual.Registro {
					if err := c.Estado.Avancar(canal, visto); err != nil {
						return err
					}
				}
				info, err := c.Logs.Info(canal)
				if err != nil {
					return err
				}
				visto = estado.Posicao{Registro: info.MaisRecente, Instante: time.Now()}
			}
			dormir(ctx, c.Ritmo.Consulta)
			continue
		}

		var lote []eventos.Evento
		var ultima estado.Posicao
		for _, texto := range textos {
			e, err := eventos.LerXML(texto)
			if err != nil {
				slog.Error("evento ilegível, ignorado", "canal", canal, "erro", err)
				continue
			}
			ultima = estado.Posicao{Registro: e.Registro, Instante: e.OcorridoEm}
			if eventos.Interessa(lista, e) && logins.Enviar(e) {
				lote = append(lote, e)
			}
		}
		if len(lote) > 0 && !c.entregar(ctx, canal, lote) {
			return ctx.Err()
		}
		if ultima.Registro > 0 {
			if err := c.Estado.Avancar(canal, ultima); err != nil {
				return err
			}
		}
		dormir(ctx, c.Ritmo.EntreLotes)
	}
	return ctx.Err()
}

// entregar insiste até o servidor confirmar. Só devolve falso se o agente for encerrado.
func (c *Coletor) entregar(ctx context.Context, canal string, lote []eventos.Evento) bool {
	espera := c.Ritmo.Nova
	for ctx.Err() == nil {
		r, err := c.Destino.Eventos(ctx, lote)
		if err == nil {
			if len(r.Rejeitados) > 0 {
				motivos := map[string]int{}
				for _, rejeitado := range r.Rejeitados {
					motivos[rejeitado.Motivo]++
				}
				slog.Warn("o servidor recusou eventos", "canal", canal, "motivos", motivos)
			}
			return true
		}
		if ctx.Err() != nil {
			return false
		}

		pausa := espera
		espera = min(espera*2, c.Ritmo.MaximaNova)
		var resposta *envio.Erro
		if errors.As(err, &resposta) {
			switch resposta.Status {
			case http.StatusRequestEntityTooLarge:
				if len(lote) == 1 {
					slog.Error("evento grande demais, descartado", "canal", canal, "id", lote[0].ID, "registro", lote[0].Registro)
					return true
				}
				meio := len(lote) / 2
				return c.entregar(ctx, canal, lote[:meio]) && c.entregar(ctx, canal, lote[meio:])
			case http.StatusTooManyRequests:
				pausa = max(pausa, resposta.Esperar)
			case http.StatusUnauthorized, http.StatusBadRequest, http.StatusUnsupportedMediaType:
				pausa = c.Ritmo.Longa
			}
		}
		slog.Warn("envio falhou, nova tentativa em breve", "canal", canal, "espera", pausa, "erro", err)
		dormir(ctx, pausa)
	}
	return false
}

// pulsar não insiste nem registra cada falha: o sinal de vida já faz isso, e o próximo pulso vem logo.
func (c *Coletor) pulsar(ctx context.Context) {
	espera := c.Ritmo.Nova
	for ctx.Err() == nil {
		dormir(ctx, c.Ritmo.Pulso)
		if ctx.Err() != nil {
			return
		}
		err := c.Destino.Pulso(ctx, c.Pulsar())
		if err == nil {
			espera = c.Ritmo.Nova
			continue
		}
		var resposta *envio.Erro
		if errors.As(err, &resposta) && resposta.Status < http.StatusInternalServerError {
			// Servidor mais antigo, sem esta rota, ou token recusado: não adianta insistir a cada segundo.
			dormir(ctx, c.Ritmo.Longa)
			continue
		}
		dormir(ctx, espera)
		espera = min(espera*2, c.Ritmo.MaximaNova)
	}
}

type canalDoSinal struct {
	Canal    string  `json:"canal"`
	Modo     string  `json:"modo"`
	Tamanho  uint64  `json:"tamanho_bytes"`
	Maximo   uint64  `json:"maximo_bytes"`
	Enviado  *uint64 `json:"registro_enviado"`
	Ultimo   *uint64 `json:"registro_ultimo"`
	Problema *string `json:"erro"`
}

type sinal struct {
	Versao  string          `json:"versao"`
	Perfil  string          `json:"perfil"`
	Canais  []canalDoSinal  `json:"canais"`
	Saude   saude.Saude     `json:"saude"`
	Lacunas []estado.Lacuna `json:"lacunas"`
}

func seHouver(registro uint64) *uint64 {
	if registro == 0 {
		return nil
	}
	return &registro
}

func (c *Coletor) sinalizar(ctx context.Context, canais map[string][]eventos.Seletor) {
	for ctx.Err() == nil {
		s := sinal{Versao: c.Versao, Perfil: c.Perfil, Saude: c.Medir(), Lacunas: c.Estado.Lacunas()}
		// O restante vai no próximo sinal: o protocolo aceita até 100.
		s.Lacunas = s.Lacunas[:min(len(s.Lacunas), 100)]
		for canal := range canais {
			item := canalDoSinal{Canal: canal, Modo: "desconhecido", Enviado: seHouver(c.Estado.Posicao(canal).Registro)}
			c.mu.Lock()
			problema, falhou := c.falhas[canal]
			c.mu.Unlock()
			if info, err := c.Logs.Info(canal); err == nil {
				item.Modo, item.Tamanho, item.Maximo = info.Modo, info.Tamanho, info.Maximo
				item.Ultimo = seHouver(info.MaisRecente)
			} else if !falhou {
				problema, falhou = err.Error(), true
			}
			if falhou {
				curto := []rune(problema)
				problema = string(curto[:min(len(curto), 500)])
				item.Problema = &problema
			}
			s.Canais = append(s.Canais, item)
		}
		if err := c.Destino.Sinal(ctx, s); err != nil {
			if ctx.Err() == nil {
				slog.Warn("sinal de vida não entregue", "erro", err)
			}
		} else if err := c.Estado.LacunasEntregues(s.Lacunas); err != nil {
			slog.Error("não foi possível gravar o estado", "erro", err)
		}
		dormir(ctx, c.Ritmo.Sinal)
	}
}
