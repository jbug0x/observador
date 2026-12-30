package eventos

import (
	"testing"
	"time"
)

func TestLoginsEscolheOQueEnviar(t *testing.T) {
	inicio := time.Date(2026, 1, 15, 12, 0, 0, 0, time.UTC)
	var l Logins
	passo := func(nome string, quer bool, id int, minuto float64, dados map[string]string) {
		t.Helper()
		if dados["TargetUserName"] == "" {
			dados["TargetUserName"] = "Maria.Teste"
		}
		e := Evento{Provedor: auditoria, ID: id, OcorridoEm: inicio.Add(time.Duration(minuto * float64(time.Minute))), Dados: dados}
		if l.Enviar(e) != quer {
			t.Errorf("%s: esperava %v", nome, quer)
		}
	}
	type d = map[string]string
	kerberos := func(ip, status string) d { return d{"IpAddress": ip, "Status": status} }
	ldap := func() d {
		return d{"IpAddress": "192.0.2.50", "LogonProcessName": "Advapi", "ProcessName": `C:\Windows\System32\lsass.exe`}
	}

	passo("primeiro login", true, 4768, 0, kerberos("192.0.2.21", "0x0"))
	passo("repetido em seguida", false, 4768, 1, kerberos("192.0.2.21", "0x0"))
	passo("de outro computador", true, 4768, 1, kerberos("192.0.2.22", "0x0"))
	passo("depois do intervalo", true, 4768, 6, kerberos("192.0.2.21", "0x0"))
	passo("falha sempre passa", true, 4771, 7, kerberos("192.0.2.21", "0x18"))
	passo("certo depois da falha", true, 4768, 7.1, kerberos("192.0.2.21", "0x0"))
	passo("falha no 4776", true, 4776, 7.2, d{"Status": "0xc000006a"})
	passo("zero por extenso", true, 4776, 8, d{"Status": "0x00000000"})
	passo("computador", false, 4768, 9, d{"TargetUserName": "PC-021$", "Status": "0x0"})
	passo("falha de computador", true, 4768, 9, d{"TargetUserName": "PC-021$", "Status": "0x6"})

	passo("LDAP", true, 4624, 10, ldap())
	passo("LDAP repetido", false, 4624, 10.5, ldap())
	passo("Wi-Fi", true, 4624, 11, d{"LogonProcessName": "CHAP"})
	passo("tela do servidor", true, 4624, 12, d{"LogonProcessName": "User32 "})
	passo("pasta de rede", false, 4624, 13, d{"LogonProcessName": "Kerberos"})
	passo("NTLM já vem no 4776", false, 4624, 14, d{"LogonProcessName": "NtLmSsp "})
	passo("serviço", false, 4624, 15, d{"LogonProcessName": "Advapi", "ProcessName": `C:\Windows\System32\services.exe`})
	passo("outros eventos", true, 4740, 16, d{})
}
