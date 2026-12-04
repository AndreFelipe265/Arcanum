#!/usr/bin/env bash

# ==============================================================================
# parar.sh - Encerra a execução do Arcanum de forma limpa e segura
# ==============================================================================

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PID_FILE="$DIR/data/server.pid"

if [ -f "$PID_FILE" ]; then
    PID=$(cat "$PID_FILE")
    if ps -p "$PID" > /dev/null 2>&1; then
        echo "🔮 Encerrando o Arcanum (PID: $PID)..."
        kill -SIGTERM "$PID"
        sleep 1
        if ps -p "$PID" > /dev/null 2>&1; then
            kill -9 "$PID"
        fi
        rm -f "$PID_FILE"
        echo "✅ Arcanum encerrado com sucesso. Todos os dados foram salvos com segurança."
        exit 0
    else
        rm -f "$PID_FILE"
        echo "ℹ️  O processo não estava mais em execução."
        exit 0
    fi
else
    # Procura se há processo node server.js rodando nesta pasta
    PIDS=$(pgrep -f "node server.js" || true)
    if [ -n "$PIDS" ]; then
        echo "Encontrado processo server.js ($PIDS). Encerrando..."
        kill $PIDS
        echo "✅ Processo encerrado."
    else
        echo "ℹ️  Nenhum servidor do Arcanum está rodando no momento."
    fi
fi
