// Package eventos define o que é coletado e o formato de cada evento.
package eventos

import (
	"encoding/xml"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// Evento segue docs/protocolo.md.
type Evento struct {
	Canal      string            `json:"canal"`
	Provedor   string            `json:"provedor"`
	ID         int               `json:"id"`
	Registro   uint64            `json:"registro"`
	OcorridoEm time.Time         `json:"ocorrido_em"`
	Dados      map[string]string `json:"dados"`
}

type no struct {
	XMLName   xml.Name
	Atributos []xml.Attr `xml:",any,attr"`
	Texto     string     `xml:",chardata"`
	Filhos    []no       `xml:",any"`
}

func (n no) atributo(nome string) string {
	for _, a := range n.Atributos {
		if a.Name.Local == nome {
			return a.Value
		}
	}
	return ""
}

var referencia = regexp.MustCompile(`&#(x[0-9a-fA-F]+|[0-9]+);`)

func caractereValido(r rune) bool {
	return r == '\t' || r == '\n' || r == '\r' || (r >= 0x20 && r <= 0xD7FF) ||
		(r >= 0xE000 && r <= 0xFFFD) || (r >= 0x10000 && r <= 0x10FFFF)
}

// limparXML tira caracteres que o XML proíbe, mas que o Windows deixa passar.
func limparXML(texto string) string {
	texto = referencia.ReplaceAllStringFunc(texto, func(ref string) string {
		numero, base := ref[2:len(ref)-1], 10
		if numero[0] == 'x' {
			numero, base = numero[1:], 16
		}
		if v, err := strconv.ParseUint(numero, base, 32); err != nil || v > 0x10FFFF || !caractereValido(rune(v)) {
			return ""
		}
		return ref
	})
	return strings.Map(func(r rune) rune {
		if caractereValido(r) {
			return r
		}
		return -1
	}, texto)
}

// LerXML converte o XML que o Windows gera para um evento.
func LerXML(texto string) (Evento, error) {
	var raiz no
	if err := xml.Unmarshal([]byte(limparXML(texto)), &raiz); err != nil {
		return Evento{}, fmt.Errorf("XML do evento: %w", err)
	}
	e := Evento{Dados: map[string]string{}}
	var err error
	for _, parte := range raiz.Filhos {
		switch parte.XMLName.Local {
		case "System":
			for _, campo := range parte.Filhos {
				valor := strings.TrimSpace(campo.Texto)
				switch campo.XMLName.Local {
				case "Provider":
					e.Provedor = campo.atributo("Name")
				case "EventID":
					e.ID, err = strconv.Atoi(valor)
				case "EventRecordID":
					e.Registro, err = strconv.ParseUint(valor, 10, 64)
				case "TimeCreated":
					e.OcorridoEm, err = time.Parse(time.RFC3339Nano, campo.atributo("SystemTime"))
				case "Channel":
					e.Canal = valor
				}
				if err != nil {
					return Evento{}, fmt.Errorf("campo %s: %w", campo.XMLName.Local, err)
				}
			}
		case "EventData":
			for i, campo := range parte.Filhos {
				nome := campo.atributo("Name")
				if nome == "" {
					nome = strconv.Itoa(i + 1) // provedores antigos não dão nome aos campos
				}
				e.Dados[nome] = strings.TrimSpace(campo.Texto)
			}
		case "UserData":
			folhas(parte.Filhos, e.Dados)
		}
	}
	if e.Canal == "" || e.Provedor == "" || e.OcorridoEm.IsZero() {
		return Evento{}, fmt.Errorf("evento sem canal, provedor ou horário")
	}
	tirarDocumento(e)
	return e, nil
}

// Onde cada evento de impressão traz o nome do documento.
var campoDoDocumento = map[int]string{
	307: "param2", 308: "param2", 309: "param2", 310: "param2", 311: "param2", 314: "param2", 352: "param2",
	350: "param1", 372: "param1",
}

// tirarDocumento apaga o nome do documento impresso: ele pode revelar o conteúdo e nunca sai do servidor.
func tirarDocumento(e Evento) {
	if !strings.EqualFold(e.Provedor, "Microsoft-Windows-PrintService") {
		return
	}
	campo := campoDoDocumento[e.ID]
	for nome := range e.Dados {
		// O nome do campo varia: param1, Param1 ou só a posição.
		if campo != "" && (strings.EqualFold(nome, campo) || nome == strings.TrimPrefix(campo, "param")) ||
			strings.Contains(strings.ToLower(nome), "document") {
			delete(e.Dados, nome)
		}
	}
}

func folhas(nos []no, dados map[string]string) {
	for _, n := range nos {
		if len(n.Filhos) > 0 {
			folhas(n.Filhos, dados)
		} else {
			dados[n.XMLName.Local] = strings.TrimSpace(n.Texto)
		}
	}
}
