package main

import (
	"errors"
	"io/fs"
	"os"
	"sync"
)

const maximoDoLog = 5 << 20

// arquivoLog guarda o log do agente em até dois arquivos de 5 MB.
type arquivoLog struct {
	mu      sync.Mutex
	caminho string
	f       *os.File
	tamanho int64
}

func abrirLog(caminho string) (*arquivoLog, error) {
	a := &arquivoLog{caminho: caminho}
	return a, a.abrir()
}

func (a *arquivoLog) abrir() error {
	f, err := os.OpenFile(a.caminho, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	info, err := f.Stat()
	if err != nil {
		f.Close()
		return err
	}
	a.f, a.tamanho = f, info.Size()
	return nil
}

func (a *arquivoLog) Write(p []byte) (int, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.tamanho+int64(len(p)) > maximoDoLog {
		a.f.Close()
		anterior := a.caminho + ".1"
		if err := os.Remove(anterior); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return 0, err
		}
		if err := os.Rename(a.caminho, anterior); err != nil {
			return 0, err
		}
		if err := a.abrir(); err != nil {
			return 0, err
		}
	}
	n, err := a.f.Write(p)
	a.tamanho += int64(n)
	return n, err
}

func (a *arquivoLog) Close() error { return a.f.Close() }
