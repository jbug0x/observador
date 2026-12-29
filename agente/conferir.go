package main

import (
	"errors"
	"fmt"
	"maps"
	"slices"

	"github.com/jbug0x/observador/agente/interno/eventos"
	"github.com/jbug0x/observador/agente/interno/logwin"
)

func conferir(caminho string) error {
	_, cfg, err := preparar(caminho)
	if err != nil {
		return err
	}
	fmt.Printf("Configuração válida: perfil %s, servidor %s.\n", cfg.Perfil, cfg.Servidor)
	canais := eventos.PorCanal(cfg.Seletores)
	var falhas []error
	for _, canal := range slices.Sorted(maps.Keys(canais)) {
		info, err := logwin.LerInfo(canal)
		if err == nil {
			var a *logwin.Assinatura
			if a, err = logwin.Assinar(canal, eventos.Consulta(canal, canais[canal]), 0); err == nil {
				a.Fechar()
			}
		}
		if err != nil {
			falhas = append(falhas, err)
			continue
		}
		fmt.Printf("Canal %s: %d tipos de evento, %d de %d MB, modo %s.\n",
			canal, len(canais[canal]), info.Tamanho>>20, info.Maximo>>20, info.Modo)
		if info.Modo != "circular" {
			fmt.Println("  Atenção: quando este log enche, o Windows pode parar de gravar eventos novos.")
		}
	}
	return errors.Join(falhas...)
}
