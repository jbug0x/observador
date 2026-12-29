// Package estado guarda em disco até onde cada canal foi confirmado pelo servidor.
package estado

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"slices"
	"sync"
	"time"
)

// Posicao é o último registro já tratado de um canal.
type Posicao struct {
	Registro uint64    `json:"registro"`
	Instante time.Time `json:"instante"`
}

// Lacuna é um período em que eventos se perderam. Segue docs/protocolo.md.
type Lacuna struct {
	Canal  string    `json:"canal"`
	Inicio time.Time `json:"inicio"`
	Fim    time.Time `json:"fim"`
}

type conteudo struct {
	Posicoes map[string]Posicao `json:"posicoes"`
	Lacunas  []Lacuna           `json:"lacunas"`
}

// Estado pode ser usado por vários canais ao mesmo tempo.
type Estado struct {
	mu      sync.Mutex
	caminho string
	dados   conteudo
}

// Abrir lê o arquivo, ou começa vazio se ele não existir.
func Abrir(caminho string) (*Estado, error) {
	e := &Estado{caminho: caminho, dados: conteudo{Posicoes: map[string]Posicao{}}}
	bruto, err := os.ReadFile(caminho)
	if errors.Is(err, fs.ErrNotExist) {
		return e, nil
	}
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(bruto, &e.dados); err != nil {
		return nil, fmt.Errorf("%s: %w", caminho, err)
	}
	if e.dados.Posicoes == nil {
		e.dados.Posicoes = map[string]Posicao{}
	}
	return e, nil
}

// Posicao devolve zero quando o canal nunca foi lido.
func (e *Estado) Posicao(canal string) Posicao {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.dados.Posicoes[canal]
}

// Avancar registra a nova posição de um canal.
func (e *Estado) Avancar(canal string, p Posicao) error {
	return e.mudar(func(c *conteudo) { c.Posicoes[canal] = p })
}

// RegistrarLacuna guarda o aviso até ele ser entregue e recomeça o canal do evento mais antigo.
func (e *Estado) RegistrarLacuna(l Lacuna) error {
	return e.mudar(func(c *conteudo) {
		delete(c.Posicoes, l.Canal)
		c.Lacunas = append(c.Lacunas, l)
	})
}

// Lacunas devolve os avisos ainda não entregues.
func (e *Estado) Lacunas() []Lacuna {
	e.mu.Lock()
	defer e.mu.Unlock()
	return append([]Lacuna{}, e.dados.Lacunas...)
}

// LacunasEntregues esquece os avisos que o servidor confirmou.
func (e *Estado) LacunasEntregues(entregues []Lacuna) error {
	if len(entregues) == 0 {
		return nil
	}
	return e.mudar(func(c *conteudo) {
		c.Lacunas = slices.DeleteFunc(c.Lacunas, func(l Lacuna) bool { return slices.Contains(entregues, l) })
	})
}

// mudar só altera a memória depois que o disco aceitou.
func (e *Estado) mudar(alterar func(*conteudo)) error {
	e.mu.Lock()
	defer e.mu.Unlock()
	novo := conteudo{Posicoes: maps.Clone(e.dados.Posicoes), Lacunas: slices.Clone(e.dados.Lacunas)}
	alterar(&novo)
	bruto, err := json.MarshalIndent(novo, "", "  ")
	if err != nil {
		return err
	}
	// Grava ao lado e troca, para uma queda de energia não deixar o arquivo pela metade.
	temporario := e.caminho + ".novo"
	f, err := os.OpenFile(temporario, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
	if err != nil {
		return err
	}
	_, err = f.Write(bruto)
	if err := errors.Join(err, f.Sync(), f.Close()); err != nil {
		return err
	}
	if err := os.Rename(temporario, e.caminho); err != nil {
		return err
	}
	e.dados = novo
	return nil
}
