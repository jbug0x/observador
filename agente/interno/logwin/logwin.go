// Package logwin lê os logs do Windows pela API wevtapi. Nada aqui escreve nos logs.
package logwin

import (
	"errors"
	"fmt"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"

	"github.com/jbug0x/observador/agente/interno/eventos"
)

var (
	dll             = windows.NewLazySystemDLL("wevtapi.dll")
	evtSubscribe    = dll.NewProc("EvtSubscribe")
	evtQuery        = dll.NewProc("EvtQuery")
	evtNext         = dll.NewProc("EvtNext")
	evtRender       = dll.NewProc("EvtRender")
	evtClose        = dll.NewProc("EvtClose")
	evtBookmark     = dll.NewProc("EvtCreateBookmark")
	evtOpenLog      = dll.NewProc("EvtOpenLog")
	evtLogInfo      = dll.NewProc("EvtGetLogInfo")
	evtOpenConfig   = dll.NewProc("EvtOpenChannelConfig")
	evtConfigPropty = dll.NewProc("EvtGetChannelConfigProperty")
)

const (
	assinarDoMaisAntigo   = 2
	assinarAposMarcador   = 3
	assinarRigoroso       = 0x10000
	consultarCanal        = 1
	consultarDoFim        = 0x200
	renderizarXML         = 1
	infoTamanho           = 3
	infoMaisAntigo        = 6
	infoCheio             = 7
	configRetencao        = 6
	configBackup          = 7
	configTamanhoMaximo   = 8
	erroResultadoVencido  = windows.Errno(15011)
	erroOperacaoInvalida  = windows.Errno(4317)
	maximoPorChamada      = 100
	tamanhoInicialDoTexto = 16 * 1024
)

// ErrLacuna indica que o ponto de retomada não existe mais no log: houve perda de eventos.
var ErrLacuna = errors.New("o ponto de retomada não existe mais no log")

func fechar(h uintptr) { evtClose.Call(h) }

// Assinatura entrega os eventos existentes e depois os novos, sem voltar atrás.
type Assinatura struct {
	h     uintptr
	sinal windows.Handle
}

// Assinar começa depois do registro indicado ou, se ele for zero, do mais antigo.
func Assinar(canal, consulta string, depoisDe uint64) (*Assinatura, error) {
	texto, err := windows.UTF16PtrFromString(consulta)
	if err != nil {
		return nil, err
	}
	var marcador uintptr
	modo := uintptr(assinarDoMaisAntigo)
	if depoisDe > 0 {
		xml, err := windows.UTF16PtrFromString(fmt.Sprintf(
			`<BookmarkList><Bookmark Channel="%s" RecordId="%d" IsCurrent="true"/></BookmarkList>`, canal, depoisDe))
		if err != nil {
			return nil, err
		}
		if marcador, _, err = evtBookmark.Call(uintptr(unsafe.Pointer(xml))); marcador == 0 {
			return nil, fmt.Errorf("EvtCreateBookmark: %w", err)
		}
		defer fechar(marcador)
		modo = assinarAposMarcador | assinarRigoroso
	}
	// A API exige um sinal quando não há função de retorno; aqui a leitura é por consulta periódica.
	sinal, err := windows.CreateEvent(nil, 1, 0, nil)
	if err != nil {
		return nil, err
	}
	h, _, err := evtSubscribe.Call(0, uintptr(sinal), 0, uintptr(unsafe.Pointer(texto)), marcador, 0, 0, modo)
	if h == 0 {
		windows.CloseHandle(sinal)
		if depoisDe > 0 && (errors.Is(err, erroResultadoVencido) || errors.Is(err, windows.ERROR_NOT_FOUND)) {
			return nil, ErrLacuna
		}
		return nil, fmt.Errorf("EvtSubscribe em %s: %w", canal, err)
	}
	return &Assinatura{h, sinal}, nil
}

// Fechar libera a assinatura.
func (a *Assinatura) Fechar() {
	fechar(a.h)
	windows.CloseHandle(a.sinal)
}

// Proximos devolve até o máximo pedido em XML. Vazio quer dizer que não há mais por enquanto.
func (a *Assinatura) Proximos(maximo int) ([]string, error) {
	var textos []string
	for len(textos) < maximo {
		lote, err := proximos(a.h, min(maximo-len(textos), maximoPorChamada))
		if err != nil {
			return nil, err
		}
		if len(lote) == 0 {
			break
		}
		textos = append(textos, lote...)
	}
	return textos, nil
}

func proximos(h uintptr, maximo int) ([]string, error) {
	var alcas [maximoPorChamada]uintptr
	var lidos uint32
	ok, _, err := evtNext.Call(h, uintptr(maximo), uintptr(unsafe.Pointer(&alcas[0])), 0, 0, uintptr(unsafe.Pointer(&lidos)))
	if ok == 0 {
		// Em assinaturas, a API também usa "operação inválida" para dizer que não há eventos.
		if errors.Is(err, windows.ERROR_NO_MORE_ITEMS) || errors.Is(err, windows.ERROR_TIMEOUT) ||
			(errors.Is(err, erroOperacaoInvalida) && lidos == 0) {
			return nil, nil
		}
		return nil, fmt.Errorf("EvtNext: %w", err)
	}
	defer func() {
		for _, e := range alcas[:lidos] {
			fechar(e)
		}
	}()
	textos := make([]string, 0, lidos)
	for _, e := range alcas[:lidos] {
		texto, err := renderizar(e)
		if err != nil {
			return nil, err
		}
		textos = append(textos, texto)
	}
	return textos, nil
}

func renderizar(evento uintptr) (string, error) {
	buf := make([]uint16, tamanhoInicialDoTexto)
	for {
		var usados, campos uint32
		ok, _, err := evtRender.Call(0, evento, renderizarXML, uintptr(len(buf)*2),
			uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&usados)), uintptr(unsafe.Pointer(&campos)))
		if ok != 0 {
			return windows.UTF16ToString(buf[:usados/2]), nil
		}
		if !errors.Is(err, windows.ERROR_INSUFFICIENT_BUFFER) || int(usados/2) <= len(buf) {
			return "", fmt.Errorf("EvtRender: %w", err)
		}
		buf = make([]uint16, usados/2+1)
	}
}

// Info descreve o estado de um canal.
type Info struct {
	Modo                    string
	Tamanho, Maximo         uint64
	MaisAntigo, MaisRecente uint64
}

// variante é a EVT_VARIANT da API. Só tipos simples são lidos aqui.
type variante struct {
	valor      uint64
	quantidade uint32
	tipo       uint32
}

func (v variante) booleano() bool { return uint32(v.valor) != 0 }

// As conversões para uintptr ficam dentro de Call: só assim o Go mantém os dados no lugar.
func lerInfoDoLog(h, id uintptr) (v variante, err error) {
	var usados uint32
	ok, _, e := evtLogInfo.Call(h, id, unsafe.Sizeof(v), uintptr(unsafe.Pointer(&v)), uintptr(unsafe.Pointer(&usados)))
	if ok == 0 {
		return v, fmt.Errorf("EvtGetLogInfo: %w", e)
	}
	return v, nil
}

func lerConfigDoCanal(h, id uintptr) (v variante, err error) {
	var usados uint32
	ok, _, e := evtConfigPropty.Call(h, id, 0, unsafe.Sizeof(v), uintptr(unsafe.Pointer(&v)), uintptr(unsafe.Pointer(&usados)))
	if ok == 0 {
		return v, fmt.Errorf("EvtGetChannelConfigProperty: %w", e)
	}
	return v, nil
}

// LerInfo consulta tamanho, limites e modo de retenção de um canal.
// O Windows só mostra a configuração do Security a administradores. Sem ela, o canal continua
// legível: o modo fica "desconhecido", ou "retain" se o próprio log informar que está cheio.
func LerInfo(canal string) (Info, error) {
	var info Info
	nome, err := windows.UTF16PtrFromString(canal)
	if err != nil {
		return info, err
	}
	log, _, err := evtOpenLog.Call(0, uintptr(unsafe.Pointer(nome)), consultarCanal)
	if log == 0 {
		return info, fmt.Errorf("EvtOpenLog em %s: %w", canal, err)
	}
	defer fechar(log)
	config, _, err := evtOpenConfig.Call(0, uintptr(unsafe.Pointer(nome)), 0)
	semConfig := config == 0 && errors.Is(err, windows.ERROR_ACCESS_DENIED)
	if config == 0 && !semConfig {
		return info, fmt.Errorf("EvtOpenChannelConfig em %s: %w", canal, err)
	}
	if config != 0 {
		defer fechar(config)
	}

	var falha error
	ler := func(funcao func(h, id uintptr) (variante, error), h, id uintptr) variante {
		v, err := funcao(h, id)
		falha = errors.Join(falha, err)
		return v
	}
	info.Tamanho = ler(lerInfoDoLog, log, infoTamanho).valor
	info.MaisAntigo = ler(lerInfoDoLog, log, infoMaisAntigo).valor
	cheio := ler(lerInfoDoLog, log, infoCheio).booleano()
	var retem, arquiva bool
	if !semConfig {
		info.Maximo = ler(lerConfigDoCanal, config, configTamanhoMaximo).valor
		retem = ler(lerConfigDoCanal, config, configRetencao).booleano()
		arquiva = ler(lerConfigDoCanal, config, configBackup).booleano()
	}
	if falha != nil {
		return info, falha
	}
	// A numeração pode ter saltos: somar a quantidade ao mais antigo daria um registro errado.
	ultimo, err := naPonta(canal, consultarDoFim)
	if err != nil {
		return info, err
	}
	if ultimo != nil {
		info.MaisRecente = ultimo.Registro
	}
	switch {
	case semConfig && cheio:
		info.Modo, info.Maximo = "retain", info.Tamanho
	case semConfig:
		info.Modo = "desconhecido"
	case retem && arquiva:
		info.Modo = "autobackup"
	case retem:
		info.Modo = "retain"
	default:
		info.Modo = "circular"
	}
	return info, nil
}

// InstanteMaisAntigo devolve o horário do primeiro evento ainda guardado.
func InstanteMaisAntigo(canal string) (time.Time, error) {
	e, err := naPonta(canal, 0)
	if err != nil {
		return time.Time{}, err
	}
	if e == nil {
		return time.Now(), nil
	}
	return e.OcorridoEm, nil
}

// naPonta lê o primeiro evento do log ou, com consultarDoFim, o último. Nulo se estiver vazio.
func naPonta(canal string, sentido uintptr) (*eventos.Evento, error) {
	nome, err := windows.UTF16PtrFromString(canal)
	if err != nil {
		return nil, err
	}
	h, _, err := evtQuery.Call(0, uintptr(unsafe.Pointer(nome)), 0, consultarCanal|sentido)
	if h == 0 {
		return nil, fmt.Errorf("EvtQuery em %s: %w", canal, err)
	}
	defer fechar(h)
	textos, err := proximos(h, 1)
	if err != nil || len(textos) == 0 {
		return nil, err
	}
	e, err := eventos.LerXML(textos[0])
	if err != nil {
		return nil, err
	}
	return &e, nil
}
