# Rede Hyperledger Fabric do TCC

Scripts para criar a rede usada pela camada de transparência da lista de espera:

| Organização | MSP ID | Papel |
|---|---|---|
| Org1 | Org1MSP | CET-RJ |
| Org2 | Org2MSP | CET-SP |
| Org3 | Org3MSP | SNT |

Todas ficam no canal `lista-espera`, cada uma com seu peer, sua CA e seu CouchDB. A base é a test-network do fabric-samples, com Fabric 2.5.16 e Fabric CA 1.5.15 (ver `config.sh`).

## Pré-requisitos

- Linux (ou WSL2 no Windows)
- Node.js 18 ou mais novo, com npm (só para o chaincode)
- Docker com Docker Compose versão 2, usável sem `sudo`
- `git`, `curl`, `jq` e `tar`
- Acesso à internet na primeira instalação

## Pastas

Por padrão, o fabric-samples fica ao lado do repositório:

```
pasta-do-projeto/
├── tcc-fabric-network/   (este repositório)
└── fabric-samples/       (criado pelo instalar-fabric.sh)
```

Para usar outro lugar, defina `FABRIC_SAMPLES_DIR` antes do comando, por exemplo:

```bash
FABRIC_SAMPLES_DIR=/opt/fabric-samples bash network/subir-rede.sh
```

## Uso

Os comandos são rodados na pasta do repositório.

| Comando | O que faz |
|---|---|
| `bash network/verificar-ambiente.sh` | Confere se está tudo pronto. Não altera nada. |
| `bash network/instalar-fabric.sh` | Baixa o fabric-samples no commit fixado, os programas e as imagens do Fabric. |
| `bash network/subir-rede.sh` | Derruba a rede anterior (se houver) e sobe a rede das três organizações do zero. |
| `bash network/instalar-chaincode.sh` | Compila, testa e instala o chaincode `movimentacao` nas três organizações, com a política `AND(SNT, OR(CET-RJ, CET-SP))`. Rodar de novo depois de mudar o código atualiza o chaincode. |
| `bash network/iniciar-rede-teste.sh` | **Atalho completo:** sobe a rede, instala o chaincode, sobe a API real e roda o simulador em um único comando. Aceita `--sem-simulador` para não disparar os 100 eventos de simulação. |
| `bash network/parar-rede-teste.sh` | **Atalho de encerramento:** desliga os contêineres da API/configtxlator e derruba toda a rede Fabric. |
| `bash network/derrubar-rede.sh` | Desliga a rede e apaga certificados e ledgers. |

Num computador novo, a ordem é:

1. `verificar-ambiente.sh`
2. `instalar-fabric.sh`
3. `verificar-ambiente.sh` de novo
4. `subir-rede.sh`
5. `instalar-chaincode.sh`
6. ligar a API à rede (seção "Executando com a rede Fabric real" do README principal)

O `instalar-chaincode.sh` precisa do Node.js 18 ou mais novo (para compilar o TypeScript). Na primeira instalação, o contêiner do chaincode baixa as bibliotecas do npm, então o Docker precisa de acesso à internet.

O resultado de cada comando do Fabric fica em `fabric-samples/rede-tcc.log`.

## Proteções

- **Nada é alterado se faltar algo:** o `subir-rede.sh` confere o ambiente antes de mexer em qualquer coisa.
- **Não mexe na rede de outra pessoa:** se existir um contêiner com o mesmo nome, mas criado a partir de outra pasta (outro usuário no mesmo servidor), os scripts param sem alterar nada.
- **Não troca o commit de um fabric-samples existente:** se a pasta estiver em outro commit, o `instalar-fabric.sh` só avisa.
