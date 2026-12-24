#!/usr/bin/env bash
# Testa no computador o que não depende da placa, e monta o leitor da escuta. Precisa só do g++ (ou clang).
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p saida
C="${CXX:-c++} -std=c++17 -Wall -Wextra -Ilib/box"
$C test/teste.cpp -o saida/teste
./saida/teste
$C -O2 ferramentas/ler-escuta.cpp -o saida/ler-escuta
echo "Leitor da escuta: saida/ler-escuta <arquivo.log>"
