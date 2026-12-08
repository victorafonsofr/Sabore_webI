(function () {
    'use strict';

    const MAXIMO_FOTO = 700 * 1024;
    const formulario = document.getElementById('form-publicar');
    const lista = document.getElementById('lista-campos-ingredientes');
    const mensagem = document.getElementById('mensagem-publicar');
    const botao = document.getElementById('botao-publicar');

    function criarCampo(classe, rotulo, tipo, tamanho) {
        const campo = document.createElement('input');
        campo.className = classe;
        campo.type = tipo;
        campo.placeholder = rotulo;
        campo.setAttribute('aria-label', rotulo);
        if (tamanho) campo.maxLength = tamanho;
        return campo;
    }

    function adicionarIngrediente() {
        const linha = document.createElement('div');
        linha.className = 'publicar-ingrediente';

        const quantidade = criarCampo('ing-quantidade', 'Quantidade', 'number');
        quantidade.min = '0.01';
        quantidade.max = '99999999';
        quantidade.step = '0.01';
        const unidade = criarCampo('ing-unidade', 'Unidade (ex.: xícaras)', 'text', 30);
        const nome = criarCampo('ing-nome', 'Ingrediente', 'text', 100);
        nome.required = true;

        const remover = document.createElement('button');
        remover.type = 'button';
        remover.textContent = 'Remover';
        remover.addEventListener('click', () => {
            if (lista.children.length > 1) linha.remove();
        });

        linha.append(quantidade, unidade, nome, remover);
        lista.appendChild(linha);
    }

    // Reduz a foto no navegador e devolve um JPEG em base64.
    async function prepararFoto(arquivo) {
        const original = await createImageBitmap(arquivo).catch(() => {
            throw new Error('Não foi possível ler a foto. Use um arquivo JPG, PNG ou WEBP.');
        });
        const escala = Math.min(1, 1200 / Math.max(original.width, original.height));
        const tela = document.createElement('canvas');
        tela.width = Math.max(1, Math.round(original.width * escala));
        tela.height = Math.max(1, Math.round(original.height * escala));
        const contexto = tela.getContext('2d');
        contexto.fillStyle = '#fff';
        contexto.fillRect(0, 0, tela.width, tela.height);
        contexto.drawImage(original, 0, 0, tela.width, tela.height);

        for (const qualidade of [0.85, 0.7, 0.55, 0.4]) {
            const base64 = tela.toDataURL('image/jpeg', qualidade).split(',')[1];
            if (base64.length * 0.75 <= MAXIMO_FOTO) return base64;
        }
        throw new Error('A foto é grande demais. Escolha outra.');
    }

    async function lerResposta(resposta) {
        const dados = await resposta.json();
        if (resposta.status === 401) window.location.href = '/login.html';
        if (!resposta.ok) throw new Error(dados.erro || 'Não foi possível concluir a solicitação.');
        return dados;
    }

    async function iniciar() {
        adicionarIngrediente();
        document.getElementById('adicionar-ingrediente').addEventListener('click', adicionarIngrediente);
        botao.disabled = true;

        try {
            const { usuario } = await lerResposta(await fetch('/api/auth/me'));
            if (!usuario) {
                window.location.href = '/login.html';
                return;
            }
            const categorias = await lerResposta(await fetch('/api/categorias'));
            const seletor = document.getElementById('categoria-receita');
            categorias.forEach((categoria) => {
                seletor.add(new Option(categoria.nome_categoria, categoria.id));
            });
            botao.disabled = false;
        } catch (erro) {
            mensagem.textContent = `${erro.message} Recarregue a página para tentar de novo.`;
        }
    }

    formulario.addEventListener('submit', async (evento) => {
        evento.preventDefault();
        mensagem.textContent = '';
        botao.disabled = true;
        const valor = (id) => document.getElementById(id).value.trim();

        try {
            const arquivo = document.getElementById('foto-receita').files[0];
            const dados = {
                nome_receita: valor('nome-receita'),
                descricao: valor('descricao-receita'),
                id_categoria: valor('categoria-receita'),
                dificuldade: valor('dificuldade-receita'),
                tempo_preparo: valor('tempo-receita'),
                modo_preparo: valor('preparo-receita'),
                ingredientes: Array.from(lista.children, (linha) => ({
                    nome: linha.querySelector('.ing-nome').value.trim(),
                    quantidade: linha.querySelector('.ing-quantidade').value,
                    unidade: linha.querySelector('.ing-unidade').value.trim()
                })),
                imagem: arquivo ? await prepararFoto(arquivo) : null
            };

            const resultado = await lerResposta(await fetch('/api/receitas', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(dados)
            }));
            window.location.href = `/receita.html?id=${resultado.id}`;
        } catch (erro) {
            mensagem.textContent = erro.message;
            botao.disabled = false;
        }
    });

    iniciar();
})();
