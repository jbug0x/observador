// Agente do Observador: lê eventos selecionados do Windows e os envia ao servidor.
// Não altera nada na máquina, não abre porta e não recebe comandos.
package main

import (
	"context"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"os"
	"os/signal"
	"path/filepath"
	"runtime"
	"runtime/debug"
	"time"

	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/svc"

	"github.com/jbug0x/observador/agente/interno/coleta"
	"github.com/jbug0x/observador/agente/interno/config"
	"github.com/jbug0x/observador/agente/interno/envio"
	"github.com/jbug0x/observador/agente/interno/estado"
	"github.com/jbug0x/observador/agente/interno/logwin"
	"github.com/jbug0x/observador/agente/interno/saude"
)

// versao é definida na compilação: -ldflags "-X main.versao=1.0.0"
var versao = "desenvolvimento"

type logs struct{}

func (logs) Assinar(canal, consulta string, depoisDe uint64) (coleta.Fonte, error) {
	a, err := logwin.Assinar(canal, consulta, depoisDe)
	if err != nil {
		return nil, err
	}
	return a, nil
}
func (logs) Info(canal string) (logwin.Info, error) { return logwin.LerInfo(canal) }
func (logs) InstanteMaisAntigo(canal string) (time.Time, error) {
	return logwin.InstanteMaisAntigo(canal)
}

func preparar(caminho string) (*coleta.Coletor, *config.Config, error) {
	cfg, err := config.Ler(caminho)
	if err != nil {
		return nil, nil, err
	}
	if _, err := cfg.Token(); err != nil {
		return nil, nil, err
	}
	cliente, err := envio.Novo(cfg.Servidor, cfg.ArquivoCA, cfg.Token)
	if err != nil {
		return nil, nil, err
	}
	guardado, err := estado.Abrir(filepath.Join(cfg.Pasta, "estado.json"))
	if err != nil {
		return nil, nil, err
	}
	return &coleta.Coletor{
		Versao: versao, Perfil: cfg.Perfil, Seletores: cfg.Seletores,
		Logs: logs{}, Destino: cliente, Estado: guardado,
		Medir: saude.Novo(cfg.Servicos).Medir, Pulsar: saude.Novo(nil).Pulso, Ritmo: coleta.Padrao,
	}, cfg, nil
}

// limitar evita que o agente dispute recursos com o servidor observado.
func limitar() {
	runtime.GOMAXPROCS(1)
	debug.SetMemoryLimit(128 << 20)
	_ = windows.SetPriorityClass(windows.CurrentProcess(), windows.BELOW_NORMAL_PRIORITY_CLASS)
}

func executar(ctx context.Context, caminho string, console bool) error {
	limitar()
	// O log abre antes de tudo, para um erro de configuração no serviço deixar rastro.
	arquivo, err := abrirLog(filepath.Join(filepath.Dir(caminho), "agente.log"))
	if err != nil {
		return err
	}
	defer arquivo.Close()
	var saida io.Writer = arquivo
	if console {
		saida = io.MultiWriter(arquivo, os.Stderr)
	}
	slog.SetDefault(slog.New(slog.NewTextHandler(saida, nil)))

	c, cfg, err := preparar(caminho)
	if err != nil {
		slog.Error("não foi possível iniciar", "erro", err)
		return err
	}
	slog.Info("agente iniciado", "versao", versao, "perfil", cfg.Perfil, "servidor", cfg.Servidor.String(), "eventos", len(cfg.Seletores))
	c.Executar(ctx)
	slog.Info("agente encerrado")
	return nil
}

type servico struct{ caminho string }

func (s servico) Execute(_ []string, pedidos <-chan svc.ChangeRequest, situacao chan<- svc.Status) (bool, uint32) {
	situacao <- svc.Status{State: svc.StartPending}
	ctx, cancelar := context.WithCancel(context.Background())
	defer cancelar()
	fim := make(chan error, 1)
	go func() { fim <- executar(ctx, s.caminho, false) }()
	atual := svc.Status{State: svc.Running, Accepts: svc.AcceptStop | svc.AcceptShutdown}
	situacao <- atual
	for {
		select {
		case err := <-fim:
			if err != nil {
				return true, 1
			}
			return false, 0
		case p := <-pedidos:
			switch p.Cmd {
			case svc.Interrogate:
				situacao <- atual
			case svc.Stop, svc.Shutdown:
				atual = svc.Status{State: svc.StopPending}
				situacao <- atual
				cancelar()
			}
		}
	}
}

func main() {
	padrao := filepath.Join(os.Getenv("ProgramData"), "Observador", "agente.yaml")
	caminho := flag.String("config", padrao, "caminho do agente.yaml")
	verificar := flag.Bool("verificar", false, "confere a configuração e o acesso aos logs, sem enviar nada")
	mostrar := flag.Bool("versao", false, "mostra a versão")
	flag.Parse()

	var err error
	if noServico, _ := svc.IsWindowsService(); noServico {
		err = svc.Run("Observador", servico{*caminho})
	} else if *mostrar {
		fmt.Println(versao)
	} else if *verificar {
		err = conferir(*caminho)
	} else {
		ctx, cancelar := signal.NotifyContext(context.Background(), os.Interrupt)
		defer cancelar()
		err = executar(ctx, *caminho, true)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "erro:", err)
		os.Exit(1)
	}
}
