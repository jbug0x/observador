package logwin

import (
	"errors"
	"testing"

	"github.com/jbug0x/observador/agente/interno/eventos"
)

// Usa o log System deste computador, que qualquer usuário pode ler.
const tudo = `<QueryList><Query Id="0"><Select Path="System">*</Select></Query></QueryList>`

func lerRegistros(t *testing.T, depoisDe uint64, maximo int) []uint64 {
	t.Helper()
	a, err := Assinar("System", tudo, depoisDe)
	if err != nil {
		t.Fatal(err)
	}
	defer a.Fechar()
	textos, err := a.Proximos(maximo)
	if err != nil {
		t.Fatal(err)
	}
	var registros []uint64
	for _, texto := range textos {
		e, err := eventos.LerXML(texto)
		if err != nil {
			t.Fatalf("%v\n%s", err, texto)
		}
		registros = append(registros, e.Registro)
	}
	return registros
}

func TestRetomaDepoisDoMarcador(t *testing.T) {
	info, err := LerInfo("System")
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("%+v", info)
	primeiros := lerRegistros(t, 0, 300)
	if len(primeiros) < 20 {
		t.Skip("log System com poucos eventos")
	}
	if primeiros[0] != info.MaisAntigo {
		t.Errorf("começou em %d, esperava %d", primeiros[0], info.MaisAntigo)
	}
	seguintes := lerRegistros(t, primeiros[9], 10)
	for i, r := range seguintes {
		if r != primeiros[10+i] {
			t.Fatalf("retomada fora de ordem: %v, esperava %v", seguintes, primeiros[10:20])
		}
	}
}

func TestMarcadorInexistenteViraLacuna(t *testing.T) {
	info, err := LerInfo("System")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := Assinar("System", tudo, info.MaisRecente+1_000_000); !errors.Is(err, ErrLacuna) {
		t.Errorf("registro futuro: %v", err)
	}
	if info.MaisAntigo > 2 {
		if _, err := Assinar("System", tudo, info.MaisAntigo-2); !errors.Is(err, ErrLacuna) {
			t.Errorf("registro já apagado: %v", err)
		}
	}
}

func TestConsultaDosPerfisEhAceita(t *testing.T) {
	for _, nome := range []string{"basico", "impressao", "arquivos", "controlador-de-dominio"} {
		lista, _, err := eventos.Perfil(nome)
		if err != nil {
			t.Fatal(err)
		}
		// Troca o canal para poder testar sem ser administrador.
		a, err := Assinar("System", eventos.Consulta("System", lista), 0)
		if err != nil {
			t.Fatalf("%s: %v", nome, err)
		}
		if _, err := a.Proximos(10); err != nil {
			t.Errorf("%s: %v", nome, err)
		}
		a.Fechar()
	}
}

func TestInstanteMaisAntigo(t *testing.T) {
	quando, err := InstanteMaisAntigo("System")
	if err != nil || quando.IsZero() {
		t.Fatal(quando, err)
	}
}

// A posição avança por registros que o filtro não pega; a retomada precisa aceitá-los.
func TestMarcadorPodeSerDeEventoForaDoFiltro(t *testing.T) {
	info, err := LerInfo("System")
	if err != nil {
		t.Fatal(err)
	}
	const nenhum = `<QueryList><Query Id="0"><Select Path="System">*[System[(EventID=65535)]]</Select></Query></QueryList>`
	a, err := Assinar("System", nenhum, info.MaisRecente)
	if err != nil {
		t.Fatal(err)
	}
	defer a.Fechar()
	if textos, err := a.Proximos(10); err != nil || len(textos) != 0 {
		t.Fatal(textos, err)
	}
}

func TestMaisRecenteEhOUltimoDoLog(t *testing.T) {
	info, err := LerInfo("System")
	if err != nil {
		t.Fatal(err)
	}
	// Depois do último não pode haver mais nada, salvo o que chegou durante o teste.
	seguintes := lerRegistros(t, info.MaisRecente, 100)
	if info.MaisRecente < info.MaisAntigo || len(seguintes) > 20 {
		t.Errorf("mais recente %d, mais antigo %d, %d eventos depois", info.MaisRecente, info.MaisAntigo, len(seguintes))
	}
}
