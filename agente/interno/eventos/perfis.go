package eventos

import (
	"bytes"
	"encoding/xml"
	"fmt"
	"slices"
	"strings"
)

// Seletor identifica um tipo de evento: o mesmo ID pode existir em provedores diferentes.
type Seletor struct {
	Canal    string `yaml:"canal"`
	Provedor string `yaml:"provedor"`
	ID       int    `yaml:"id"`
	// SoFalhas deixa de fora os eventos de êxito, em geral muito numerosos.
	SoFalhas bool `yaml:"so_falhas"`
}

func (s Seletor) mesmo(o Seletor) bool {
	return s.ID == o.ID && strings.EqualFold(s.Canal, o.Canal) && strings.EqualFold(s.Provedor, o.Provedor)
}

const (
	auditoria = "Microsoft-Windows-Security-Auditing"
	registro  = "Microsoft-Windows-Eventlog"

	canalDeImpressao = "Microsoft-Windows-PrintService/Admin"
)

func seguranca(ids ...int) []Seletor {
	var s []Seletor
	for _, id := range ids {
		s = append(s, Seletor{Canal: "Security", Provedor: auditoria, ID: id})
	}
	return s
}

func de(canal, provedor string, ids ...int) []Seletor {
	var s []Seletor
	for _, id := range ids {
		s = append(s, Seletor{Canal: canal, Provedor: provedor, ID: id})
	}
	return s
}

// comum interessa em qualquer servidor.
func comum() []Seletor {
	return append(seguranca(
		4625, 4740, 4767, // falhas de logon e bloqueios
		4720, 4722, 4723, 4724, 4725, 4726, 4738, 4781, // contas
		4731, 4732, 4733, 4734, // grupos locais
		4719, // política de auditoria
	),
		Seletor{Canal: "Security", Provedor: registro, ID: 1102},
		Seletor{Canal: "System", Provedor: registro, ID: 104},
		Seletor{Canal: "System", Provedor: "Service Control Manager", ID: 7045},
		Seletor{Canal: "System", Provedor: "Microsoft-Windows-Kernel-Power", ID: 41},
		Seletor{Canal: "System", Provedor: "EventLog", ID: 6008},
		Seletor{Canal: "System", Provedor: "User32", ID: 1074},
	)
}

func basico() []Seletor {
	return append(comum(), seguranca(4624)...) // logons certos
}

// Em servidores com uma função só, os logons certos ficam de fora: são muitos e desviam do foco.
func comFuncao() []Seletor {
	return append(comum(), de("System", "Service Control Manager", 7031, 7034)...) // serviço caiu
}

func impressao() []Seletor {
	return append(comFuncao(), de(canalDeImpressao, "Microsoft-Windows-PrintService",
		372, 314, // documento não impresso
		315, 319, 320, 361, 367, // impressora indisponível
		99, 363, // o spooler falhou
		215, 808, // driver e módulo recusados
	)...)
}

func arquivos() []Seletor {
	lista := append(comFuncao(), de("System", "disk", 7, 11, 52, 153)...)
	// O provedor do NTFS mudou de nome conforme a versão do Windows.
	lista = append(lista, de("System", "Ntfs", 55, 131)...)
	lista = append(lista, de("System", "Microsoft-Windows-Ntfs", 55, 131, 140)...)
	return append(lista, de("System", "volsnap", 25, 36)...) // versões anteriores perdidas
}

func controladorDeDominio() []Seletor {
	return append(basico(), seguranca(
		4768, 4771, 4776, // Kerberos e NTLM
		4741, 4742, 4743, // computadores
		4727, 4728, 4729, 4730, // grupos globais
		4754, 4756, 4757, 4758, // grupos universais
		4739,             // política do domínio
		5136, 5137, 5141, // objetos do AD
	)...)
}

type perfil struct {
	seletores func() []Seletor
	servicos  []string
}

var perfis = map[string]perfil{
	"basico":    {basico, []string{"EventLog", "W32Time"}},
	"impressao": {impressao, []string{"EventLog", "W32Time", "Spooler", "LanmanServer"}},
	"arquivos":  {arquivos, []string{"EventLog", "W32Time", "LanmanServer"}},
	"controlador-de-dominio": {controladorDeDominio,
		[]string{"EventLog", "W32Time", "NTDS", "Netlogon", "Kdc", "DNS", "DFSR", "ADWS"}},
}

// Perfil devolve os eventos e os serviços acompanhados em um tipo de servidor.
func Perfil(nome string) ([]Seletor, []string, error) {
	p, ok := perfis[nome]
	if !ok {
		return nil, nil, fmt.Errorf("perfil desconhecido: %q", nome)
	}
	return p.seletores(), slices.Clone(p.servicos), nil
}

// Ajustar aplica o que o administrador incluiu e retirou.
func Ajustar(base, incluir, ignorar []Seletor) []Seletor {
	contem := func(lista []Seletor, s Seletor) bool { return slices.ContainsFunc(lista, s.mesmo) }
	var final []Seletor
	for _, s := range append(slices.Clone(incluir), base...) {
		if !contem(final, s) && !contem(ignorar, s) {
			final = append(final, s)
		}
	}
	return final
}

// PorCanal agrupa os seletores, pois cada canal é lido separadamente.
func PorCanal(lista []Seletor) map[string][]Seletor {
	canais := map[string][]Seletor{}
	for _, s := range lista {
		canais[s.Canal] = append(canais[s.Canal], s)
	}
	return canais
}

// O Windows limita a quantidade de condições em cada Select.
const porSelect = 15

// bit "Falha de Auditoria" das palavras-chave do evento
const palavraFalha = 0x10000000000000

// Todo acesso a uma pasta do DC gera um 4624 por Kerberos: deixá-los de fora já aqui poupa o servidor.
const semRede = `EventData[Data[@Name='LogonProcessName']!='Kerberos']`

// Consulta monta o filtro que o próprio Windows aplica ao ler o canal.
func Consulta(canal string, lista []Seletor) string {
	var todos, falhas []string
	logons := false
	for _, s := range lista {
		if s.ID == logonCerto && strings.EqualFold(s.Provedor, auditoria) {
			logons = true
			continue
		}
		termo := fmt.Sprintf("EventID=%d", s.ID)
		if s.SoFalhas {
			falhas = append(falhas, termo)
		} else {
			todos = append(todos, termo)
		}
	}
	var b strings.Builder
	b.WriteString(`<QueryList><Query Id="0">`)
	escrever := func(termos []string, extra string) {
		for grupo := range slices.Chunk(termos, porSelect) {
			fmt.Fprintf(&b, `<Select Path="%s">*[System[(%s)%s]]</Select>`, escapar(canal), strings.Join(grupo, " or "), extra)
		}
	}
	escrever(todos, "")
	escrever(falhas, fmt.Sprintf(" and band(Keywords,%d)", uint64(palavraFalha)))
	if logons {
		fmt.Fprintf(&b, `<Select Path="%s">*[System[(EventID=%d)] and %s]</Select>`, escapar(canal), logonCerto, semRede)
	}
	b.WriteString(`</Query></QueryList>`)
	return b.String()
}

func escapar(texto string) string {
	var b bytes.Buffer
	_ = xml.EscapeText(&b, []byte(texto))
	return b.String()
}

// Interessa confere também o provedor, que a consulta não filtra.
func Interessa(lista []Seletor, e Evento) bool {
	return slices.ContainsFunc(lista, func(s Seletor) bool {
		return s.ID == e.ID && strings.EqualFold(s.Provedor, e.Provedor)
	})
}
