package saude

import (
	"testing"
	"time"
)

func TestMedir(t *testing.T) {
	m := Novo([]string{"EventLog", "ServicoQueNaoExiste"})
	time.Sleep(200 * time.Millisecond)
	s := m.Medir()
	if s.CPU == nil || *s.CPU < 0 || *s.CPU > 100 {
		t.Error("CPU", s.CPU)
	}
	if s.MemoriaTotal == nil || *s.MemoriaLivre == 0 || *s.MemoriaLivre > *s.MemoriaTotal {
		t.Error("memória")
	}
	if len(s.Discos) == 0 {
		t.Error("nenhum disco")
	}
	if len(s.Servicos) != 1 || s.Servicos[0].Estado != "em_execucao" {
		t.Error(s.Servicos)
	}
}
