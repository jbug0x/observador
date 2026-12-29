// Package saude mede o servidor com consultas simples, sem exigir administrador.
package saude

import (
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Disco é uma unidade fixa.
type Disco struct {
	Nome  string `json:"nome"`
	Total uint64 `json:"total_bytes"`
	Livre uint64 `json:"livre_bytes"`
}

// Servico é o estado de um serviço do Windows.
type Servico struct {
	Nome   string `json:"nome"`
	Estado string `json:"estado"`
}

// Saude segue docs/protocolo.md. Ponteiro nulo quer dizer que não foi possível medir.
type Saude struct {
	CPU          *float64  `json:"cpu_percentual"`
	MemoriaTotal *uint64   `json:"memoria_total_bytes"`
	MemoriaLivre *uint64   `json:"memoria_livre_bytes"`
	Discos       []Disco   `json:"discos"`
	Servicos     []Servico `json:"servicos"`
}

// Pulso é a parte da saúde que muda a todo instante.
type Pulso struct {
	CPU          *float64 `json:"cpu_percentual"`
	MemoriaTotal *uint64  `json:"memoria_total_bytes"`
	MemoriaLivre *uint64  `json:"memoria_livre_bytes"`
}

var (
	kernel32       = windows.NewLazySystemDLL("kernel32.dll")
	temposSistema  = kernel32.NewProc("GetSystemTimes")
	memoriaSistema = kernel32.NewProc("GlobalMemoryStatusEx")
)

type estadoMemoria struct {
	tamanho, carga                                                                      uint32
	fisicaTotal, fisicaLivre, paginaTotal, paginaLivre, virtTotal, virtLivre, virtExtra uint64
}

// Medidor guarda a leitura anterior de CPU, pois o uso é a diferença entre duas.
type Medidor struct {
	servicos      []string
	ocioso, total time.Duration
}

// Novo cria um medidor para os serviços indicados.
func Novo(servicos []string) *Medidor {
	m := &Medidor{servicos: servicos}
	m.cpu()
	return m
}

func (m *Medidor) cpu() *float64 {
	var ocioso, nucleo, usuario windows.Filetime
	ok, _, _ := temposSistema.Call(uintptr(unsafe.Pointer(&ocioso)), uintptr(unsafe.Pointer(&nucleo)), uintptr(unsafe.Pointer(&usuario)))
	if ok == 0 {
		return nil
	}
	duracao := func(f windows.Filetime) time.Duration {
		return time.Duration((uint64(f.HighDateTime)<<32 | uint64(f.LowDateTime)) * 100)
	}
	// O tempo de núcleo já inclui o ocioso.
	o, t := duracao(ocioso), duracao(nucleo)+duracao(usuario)
	deltaOcioso, deltaTotal := o-m.ocioso, t-m.total
	m.ocioso, m.total = o, t
	if deltaTotal <= 0 {
		return nil
	}
	uso := max(0, min(100, 100*(1-float64(deltaOcioso)/float64(deltaTotal))))
	return &uso
}

// Medir faz uma leitura completa.
func (m *Medidor) Medir() Saude {
	p := m.Pulso()
	return Saude{CPU: p.CPU, MemoriaTotal: p.MemoriaTotal, MemoriaLivre: p.MemoriaLivre, Discos: discos(), Servicos: estados(m.servicos)}
}

// Pulso mede só processador e memória. Quem mede em outro ritmo usa outro Medidor.
func (m *Medidor) Pulso() Pulso {
	p := Pulso{CPU: m.cpu()}
	mem := estadoMemoria{tamanho: uint32(unsafe.Sizeof(estadoMemoria{}))}
	if ok, _, _ := memoriaSistema.Call(uintptr(unsafe.Pointer(&mem))); ok != 0 {
		p.MemoriaTotal, p.MemoriaLivre = &mem.fisicaTotal, &mem.fisicaLivre
	}
	return p
}

func discos() []Disco {
	lista := []Disco{}
	unidades, err := windows.GetLogicalDrives()
	if err != nil {
		return lista
	}
	for i := range 26 {
		if unidades&(1<<i) == 0 {
			continue
		}
		nome := string(rune('A'+i)) + ":"
		raiz, _ := windows.UTF16PtrFromString(nome + `\`)
		if windows.GetDriveType(raiz) != windows.DRIVE_FIXED {
			continue
		}
		var disponivel, total, livre uint64
		if windows.GetDiskFreeSpaceEx(raiz, &disponivel, &total, &livre) == nil {
			lista = append(lista, Disco{nome, total, livre})
		}
	}
	return lista
}

var nomesDeEstado = map[uint32]string{
	windows.SERVICE_STOPPED:          "parado",
	windows.SERVICE_START_PENDING:    "iniciando",
	windows.SERVICE_STOP_PENDING:     "parando",
	windows.SERVICE_RUNNING:          "em_execucao",
	windows.SERVICE_CONTINUE_PENDING: "retomando",
	windows.SERVICE_PAUSE_PENDING:    "pausando",
	windows.SERVICE_PAUSED:           "pausado",
}

func estados(nomes []string) []Servico {
	lista := []Servico{}
	// Pede só o direito de consultar; o pacote svc/mgr exigiria administrador.
	gerente, err := windows.OpenSCManager(nil, nil, windows.SC_MANAGER_CONNECT)
	if err != nil {
		return lista
	}
	defer windows.CloseServiceHandle(gerente)
	for _, nome := range nomes {
		estado := consultar(gerente, nome)
		if estado != "" {
			lista = append(lista, Servico{nome, estado})
		}
	}
	return lista
}

func consultar(gerente windows.Handle, nome string) string {
	p, err := windows.UTF16PtrFromString(nome)
	if err != nil {
		return ""
	}
	h, err := windows.OpenService(gerente, p, windows.SERVICE_QUERY_STATUS)
	if err == windows.ERROR_SERVICE_DOES_NOT_EXIST {
		return "" // nem todo servidor tem todos os serviços do perfil
	}
	if err != nil {
		return "desconhecido"
	}
	defer windows.CloseServiceHandle(h)
	var s windows.SERVICE_STATUS
	if err := windows.QueryServiceStatus(h, &s); err != nil {
		return "desconhecido"
	}
	if texto, ok := nomesDeEstado[s.CurrentState]; ok {
		return texto
	}
	return "desconhecido"
}
