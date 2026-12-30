package eventos

import (
	"strings"
	"time"
)

const (
	logonCerto = 4624
	// Um sistema pode validar a mesma conta a cada segundo. Neste intervalo, basta o primeiro.
	repeticao    = 5 * time.Minute
	maximoContas = 5000
)

// Logins escolhe quais logins que deram certo valem ser enviados. O resto passa direto.
type Logins struct {
	vistos map[string]map[string]time.Time // conta -> origem -> último enviado
}

// Enviar diz se o evento deve ir para o servidor. Os eventos precisam chegar em ordem.
func (l *Logins) Enviar(e Evento) bool {
	if !strings.EqualFold(e.Provedor, auditoria) {
		return true
	}
	conta := strings.ToLower(e.Dados["TargetUserName"])
	switch e.ID {
	case 4625, 4771:
		delete(l.vistos, conta) // o login certo depois de uma falha sempre interessa
		return true
	case 4768, 4776:
		if !semErro(e.Dados["Status"]) {
			delete(l.vistos, conta)
			return true
		}
	case logonCerto:
		if !dePessoa(e.Dados) {
			return false
		}
	default:
		return true
	}
	// Contas terminadas em $ são de computadores e serviços gerenciados.
	if conta == "" || conta == "-" || strings.HasSuffix(conta, "$") {
		return false
	}

	origem := strings.ToLower(strings.Join([]string{
		e.Dados["IpAddress"], e.Dados["WorkstationName"], e.Dados["Workstation"], e.Dados["LogonProcessName"], e.Dados["LogonType"],
	}, "|"))
	if e.ID == 4768 {
		origem = "kerberos|" + origem
	}
	if antes, ok := l.vistos[conta][origem]; ok && e.OcorridoEm.Sub(antes).Abs() < repeticao {
		return false
	}
	if l.vistos == nil || len(l.vistos) >= maximoContas {
		l.vistos = map[string]map[string]time.Time{}
	}
	if l.vistos[conta] == nil {
		l.vistos[conta] = map[string]time.Time{}
	}
	l.vistos[conta][origem] = e.OcorridoEm
	return true
}

// semErro reconhece o zero em qualquer tamanho: 0x0, 0x00000000.
func semErro(codigo string) bool {
	digitos, ok := strings.CutPrefix(strings.ToLower(codigo), "0x")
	return ok && digitos != "" && strings.Trim(digitos, "0") == ""
}

// dePessoa separa, no 4624, quem se identificou aqui do acesso automático pela rede, que é a
// maior parte. O login em uma estação aparece no 4768 ou no 4776.
func dePessoa(dados map[string]string) bool {
	switch strings.ToLower(strings.TrimSpace(dados["LogonProcessName"])) {
	case "chap", "ias", "user32": // Wi-Fi e VPN; tela do próprio servidor
		return true
	case "advapi": // LDAP
		return strings.HasSuffix(strings.ToLower(dados["ProcessName"]), `\lsass.exe`)
	}
	return false
}
