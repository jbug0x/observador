package eventos

import (
	"strings"
	"testing"
)

const modelo = `<Event xmlns='http://schemas.microsoft.com/win/2004/08/events/event'><System>` +
	`<Provider Name='Microsoft-Windows-Security-Auditing' Guid='{0}'/><EventID Qualifiers='0'>4740</EventID>` +
	`<TimeCreated SystemTime='2026-01-15T12:00:00.1234567Z'/><EventRecordID>42</EventRecordID>` +
	`<Channel>Security</Channel></System>%DADOS%</Event>`

func ler(t *testing.T, dados string) Evento {
	t.Helper()
	e, err := LerXML(strings.Replace(modelo, "%DADOS%", dados, 1))
	if err != nil {
		t.Fatal(err)
	}
	return e
}

func TestLerXML(t *testing.T) {
	e := ler(t, `<EventData><Data Name='TargetUserName'>maria.teste &amp; cia</Data><Data>sem nome</Data></EventData>`)
	if e.ID != 4740 || e.Registro != 42 || e.Canal != "Security" || e.OcorridoEm.Year() != 2026 {
		t.Errorf("%+v", e)
	}
	if e.Dados["TargetUserName"] != "maria.teste & cia" || e.Dados["2"] != "sem nome" {
		t.Errorf("%v", e.Dados)
	}
}

func TestLerXMLComUserData(t *testing.T) {
	e := ler(t, `<UserData><LogFileCleared xmlns='x'><SubjectUserName>admin.teste</SubjectUserName></LogFileCleared></UserData>`)
	if e.Dados["SubjectUserName"] != "admin.teste" {
		t.Errorf("%v", e.Dados)
	}
}

func TestLerXMLTiraCaracteresProibidos(t *testing.T) {
	e := ler(t, "<EventData><Data Name='a'>x&#x1;y\x02z&#65;</Data></EventData>")
	if e.Dados["a"] != "xyzA" {
		t.Errorf("%q", e.Dados["a"])
	}
}

func TestLerXMLRecusaIncompleto(t *testing.T) {
	for _, texto := range []string{"", "<Event/>", "não é xml"} {
		if _, err := LerXML(texto); err == nil {
			t.Errorf("aceitou %q", texto)
		}
	}
}

func TestAjustarIncluiEIgnora(t *testing.T) {
	base, _, err := Perfil("controlador-de-dominio")
	if err != nil {
		t.Fatal(err)
	}
	novo := Seletor{Canal: "Application", Provedor: "Exemplo", ID: 1}
	lista := Ajustar(base, []Seletor{novo, novo}, []Seletor{{Canal: "security", Provedor: auditoria, ID: 4742}})
	if len(lista) != len(base) {
		t.Errorf("esperava %d, veio %d", len(base), len(lista))
	}
	for _, s := range lista {
		if s.ID == 4742 {
			t.Error("4742 deveria ter saído")
		}
	}
}

func TestInteressaConfereProvedor(t *testing.T) {
	lista := []Seletor{{Canal: "System", Provedor: "User32", ID: 1074}}
	if !Interessa(lista, Evento{Provedor: "USER32", ID: 1074}) || Interessa(lista, Evento{Provedor: "Outro", ID: 1074}) {
		t.Error("provedor não foi conferido")
	}
}

func TestConsultaFiltraFalhasEEscapaCanal(t *testing.T) {
	c := Consulta(`A"&<B`, []Seletor{{ID: 1}, {ID: 4768, SoFalhas: true}})
	if !strings.Contains(c, "(EventID=4768) and band(Keywords,4503599627370496)") || strings.Contains(c, `A"&<B`) {
		t.Error(c)
	}
}
