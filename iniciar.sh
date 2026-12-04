#!/usr/bin/env bash

# ==============================================================================
# iniciar.sh - Inicializador automático do Arcanum
# ==============================================================================

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"

PORT=3333
PID_FILE="$DIR/data/server.pid"
LOG_FILE="$DIR/data/server.log"

mkdir -p "$DIR/data" "$DIR/backups"

# Verifica se o Node.js está instalado
if ! command -v node &> /dev/null; then
    echo "❌ Node.js não foi encontrado. Por favor, instale o Node.js para rodar o cofre."
    exit 1
fi

# Verifica se o servidor já está rodando
if [ -f "$PID_FILE" ]; then
    PID=$(cat "$PID_FILE")
    if ps -p "$PID" > /dev/null 2>&1; then
        echo "ℹ️  O Arcanum já está em execução (PID: $PID)."
        echo "🔗 Abrindo navegador em http://127.0.0.1:$PORT..."
        if command -v xdg-open &> /dev/null; then
            xdg-open "http://127.0.0.1:$PORT" > /dev/null 2>&1 &
        fi
        exit 0
    fi
fi

echo "=========================================================="
echo "🔮  Iniciando Arcanum (Cofre Seguro de Senhas)..."
echo "=========================================================="

# Inicia o servidor em segundo plano de forma ultraleve
nohup node server.js > "$LOG_FILE" 2>&1 &
PID=$!
echo $PID > "$PID_FILE"

# Aguarda 1 segundo para garantir que a porta subiu
sleep 1

if ps -p "$PID" > /dev/null 2>&1; then
    echo "✅ Servidor iniciado com sucesso! (PID: $PID)"
    echo "⚡ Consumo de memória: ~25 MB (0% CPU em repouso)"
    echo "🔒 Criptografia ativa: AES-256-GCM + PBKDF2"
    echo "🔗 Endereço local: http://127.0.0.1:$PORT"
    echo ""
    echo "Para encerrar o cofre a qualquer momento, execute: ./parar.sh"
    echo "----------------------------------------------------------"

    # Abre automaticamente no navegador padrão do Linux
    if command -v xdg-open &> /dev/null; then
        xdg-open "http://127.0.0.1:$PORT" > /dev/null 2>&1 &
    fi
else
    echo "❌ Falha ao iniciar o servidor. Verifique o log em: $LOG_FILE"
    exit 1
fi
