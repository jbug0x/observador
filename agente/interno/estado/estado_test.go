package estado

import (
	"path/filepath"
	"testing"
	"time"
)

func TestSobreviveAoReinicio(t *testing.T) {
	caminho := filepath.Join(t.TempDir(), "estado.json")
	e, err := Abrir(caminho)
	if err != nil {
		t.Fatal(err)
	}
	quando := time.Now()
	lacuna := Lacuna{Canal: "System", Inicio: quando.Add(-time.Hour), Fim: quando}
	for _, err := range []error{
		e.Avancar("Security", Posicao{10, quando}),
		e.Avancar("System", Posicao{5, quando}),
		e.RegistrarLacuna(lacuna),
	} {
		if err != nil {
			t.Fatal(err)
		}
	}
	e, err = Abrir(caminho)
	if err != nil {
		t.Fatal(err)
	}
	if e.Posicao("Security").Registro != 10 || e.Posicao("System").Registro != 0 {
		t.Error("posições erradas")
	}
	pendentes := e.Lacunas()
	if len(pendentes) != 1 || !pendentes[0].Inicio.Equal(lacuna.Inicio) {
		t.Fatal(pendentes)
	}
	if err := e.LacunasEntregues(pendentes); err != nil || len(e.Lacunas()) != 0 {
		t.Error("lacuna entregue deveria sair", err)
	}
}
