# Portal de Transparência (`portal/`)

Interface web em HTML, CSS e JavaScript puros, servida pela própria API na porta `3000`.

## Abas disponíveis

1. **Consulta individual do paciente:** busca por RGCT/identificador (convertido localmente em pseudônimo HMAC-SHA256) ou pelo pseudônimo de 64 caracteres, exibindo status, órgão, posição relativa, tempo em lista, navegação temporal entre movimentações (`‹` e `›`) e botões **Ver na blockchain** e **bloco** (quando conectado à rede Fabric real).
2. **Lista por órgão e data:** reconstrói a fila de um órgão em qualquer data passada, com totais por status e filtro dinâmico por CET carregado de `GET /cets`.
3. **Gerador de pseudônimo (LGPD):** calcula o HMAC-SHA256 no navegador (via Web Crypto API com fallback em JavaScript puro em `hmac.js` para acesso via HTTP) com o segredo visível apenas para conferência durante a avaliação.

## Arquivos

- `index.html` — estrutura das três abas
- `style.css` — estilos e layout responsivo
- `app.js` — integração com a API, filtros e navegação entre datas de movimentação
- `hmac.js` — implementação pura de HMAC-SHA256 usada quando o acesso ocorre por HTTP sem TLS
