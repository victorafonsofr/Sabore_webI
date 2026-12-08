(function () {
    'use strict';

    const IMAGEM_PADRAO = '/assets/img/AdobeStock_115079322-scaled.webp';
    const IMAGENS_EXISTENTES = {
        'bolo-de-cenoura': '/assets/img/bolo-de-cenoura.jpg',
        'omelete': '/assets/img/omelete.jpeg'
    };

    async function requisicao(url, opcoes) {
        const resposta = await fetch(url, { credentials: 'same-origin', ...(opcoes || {}) });
        const dados = await resposta.json();
        if (!resposta.ok) {
            const erro = new Error(dados.erro || 'Não foi possível concluir a solicitação.');
            erro.status = resposta.status;
            throw erro;
        }
        return dados;
    }

    // Busca o usuário logado uma única vez por página (null quando ninguém está logado).
    let promessaUsuario = null;
    function obterUsuario() {
        if (!promessaUsuario) {
            promessaUsuario = requisicao('/api/auth/me')
                .then((dados) => dados.usuario || null)
                .catch(() => null);
        }
        return promessaUsuario;
    }

    // Link para o login que traz o usuário de volta para a página atual depois de entrar.
    function urlLogin(pagina) {
        const voltar = window.location.pathname + window.location.search;
        return `/${pagina || 'login'}.html?voltar=${encodeURIComponent(voltar)}`;
    }

    function irParaLogin() {
        window.location.href = urlLogin();
    }

    // IDs das receitas curtidas pelo usuário logado (a fonte oficial é o banco).
    let curtidas = new Set();
    let usuarioLogado = false;

    async function carregarCurtidas() {
        try {
            const ids = await requisicao('/api/curtidas');
            curtidas = new Set(ids.map(String));
            usuarioLogado = true;
        } catch (erro) {
            curtidas = new Set();
            usuarioLogado = false;
            // 401 significa apenas que não há ninguém logado.
            if (erro.status !== 401) throw erro;
        }
    }

    function slugReceita(nome) {
        return String(nome || '').toLocaleLowerCase('pt-BR')
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    }

    function imagemDaReceita(receita) {
        return receita.imagem_url || IMAGENS_EXISTENTES[slugReceita(receita.nome_receita)] || IMAGEM_PADRAO;
    }

    function slugDificuldade(dificuldade) {
        if (dificuldade === 'Fácil') return 'facil';
        if (dificuldade === 'Médio') return 'medio';
        if (dificuldade === 'Difícil') return 'dificil';
        return '';
    }

    function criarBotaoFavorito(receita, aoAlterar) {
        const botao = document.createElement('button');
        botao.type = 'button';
        botao.className = 'fav-btn';
        botao.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.7 5 6 5c2 0 3.4 1.1 4.2 2.4h3.6C14.6 6.1 16 5 18 5c3.3 0 5.1 3.4 3.6 6.8C19.5 16.4 12 21 12 21z"/></svg>';

        function atualizar() {
            const ativo = curtidas.has(String(receita.id));
            botao.setAttribute('aria-pressed', String(ativo));
            botao.setAttribute('aria-label', `${ativo ? 'Remover curtida' : 'Curtir'}: ${receita.nome_receita}`);
            botao.title = usuarioLogado ? '' : 'Entre na sua conta para curtir';
        }

        botao.addEventListener('click', async () => {
            // Curtir exige conta: quem não está logado vai para o login e depois volta.
            if (!usuarioLogado) {
                irParaLogin();
                return;
            }

            const id = String(receita.id);
            const ativar = !curtidas.has(id);
            botao.disabled = true;

            try {
                await requisicao(`/api/receitas/${encodeURIComponent(id)}/curtida`, {
                    method: ativar ? 'PUT' : 'DELETE'
                });
                if (ativar) curtidas.add(id);
                else curtidas.delete(id);
                atualizar();
                if (aoAlterar) aoAlterar(ativar);
            } catch (erro) {
                if (erro.status === 401) irParaLogin();
                else window.alert(erro.message);
            } finally {
                botao.disabled = false;
            }
        });

        atualizar();
        return botao;
    }

    function criarCard(receita, aoAlterar) {
        const card = document.createElement('article');
        card.className = 'card-receita';
        card.dataset.id = receita.id;

        const link = document.createElement('a');
        link.href = `/receita.html?id=${encodeURIComponent(receita.id)}`;
        link.className = 'card-link-receita';

        const imagem = document.createElement('img');
        imagem.className = 'card-img';
        imagem.src = imagemDaReceita(receita);
        imagem.alt = receita.nome_receita;
        imagem.loading = 'lazy';
        imagem.addEventListener('error', () => { imagem.src = IMAGEM_PADRAO; }, { once: true });

        const corpo = document.createElement('div');
        corpo.className = 'card-corpo';

        const titulo = document.createElement('h2');
        titulo.className = 'card-titulo';
        titulo.textContent = receita.nome_receita;

        const descricao = document.createElement('p');
        descricao.className = 'card-descricao';
        descricao.textContent = receita.descricao || 'Confira os ingredientes e o modo de preparo.';

        const categoria = document.createElement('span');
        categoria.className = 'card-categoria';
        categoria.textContent = receita.nome_categoria || '';

        const dificuldade = document.createElement('span');
        dificuldade.className = `complexidade ${slugDificuldade(receita.dificuldade)}`;
        dificuldade.textContent = receita.dificuldade || 'Não informada';

        const tempo = document.createElement('small');
        tempo.className = 'card-tempo';
        tempo.textContent = receita.tempo_preparo ? `${receita.tempo_preparo} min` : 'Tempo não informado';

        corpo.append(titulo, descricao, categoria, dificuldade, tempo);
        link.append(imagem, corpo);
        card.append(link, criarBotaoFavorito(receita, aoAlterar));
        return card;
    }

    function mostrarErro(container, mensagem) {
        container.innerHTML = '';
        const aviso = document.createElement('p');
        aviso.className = 'estado-carregamento';
        aviso.textContent = mensagem;
        container.appendChild(aviso);
    }

    async function iniciarPaginaInicial() {
        const grade = document.getElementById('receitas');
        const categorias = document.getElementById('lista-categorias');
        const busca = document.querySelector('.pesquisar .input');
        let receitas = [];
        let categoriaAtual = '';
        let termoAtual = '';

        try {
            const resultados = await Promise.all([
                requisicao('/api/receitas'),
                requisicao('/api/categorias'),
                // Uma falha nas curtidas não impede a listagem das receitas.
                carregarCurtidas().catch((erro) => console.error(erro.message))
            ]);
            receitas = resultados[0];
            const listaCategorias = resultados[1];

            categorias.innerHTML = '';
            const todas = document.createElement('a');
            todas.href = '#receitas';
            todas.textContent = 'Todas';
            todas.dataset.categoria = '';
            categorias.appendChild(todas);

            listaCategorias.forEach((categoria) => {
                const link = document.createElement('a');
                link.href = '#receitas';
                link.textContent = categoria.nome_categoria;
                link.dataset.categoria = String(categoria.id);
                categorias.appendChild(link);
            });

            categorias.addEventListener('click', (evento) => {
                const link = evento.target.closest('a[data-categoria]');
                if (!link) return;
                evento.preventDefault();
                categoriaAtual = link.dataset.categoria;
                desenhar();
            });

            if (busca) {
                busca.addEventListener('input', () => {
                    termoAtual = busca.value.trim().toLocaleLowerCase('pt-BR');
                    desenhar();
                });
            }

            function desenhar() {
                const filtradas = receitas.filter((receita) => {
                    const combinaCategoria = !categoriaAtual || String(receita.id_categoria) === categoriaAtual;
                    const texto = `${receita.nome_receita} ${receita.descricao || ''}`.toLocaleLowerCase('pt-BR');
                    return combinaCategoria && texto.includes(termoAtual);
                });

                grade.innerHTML = '';
                if (filtradas.length === 0) {
                    mostrarErro(grade, 'Nenhuma receita encontrada para essa pesquisa.');
                    return;
                }
                filtradas.forEach((receita) => grade.appendChild(criarCard(receita)));
            }

            desenhar();
        } catch (erro) {
            mostrarErro(grade, `${erro.message} Verifique se o servidor Node.js e o MySQL estão ativos.`);
        }
    }

    async function iniciarFavoritos() {
        const grade = document.getElementById('lista-favoritas');
        const vazio = document.getElementById('fav-vazio');
        const semResultado = document.getElementById('fav-sem-resultado');
        const contagem = document.getElementById('fav-contagem');
        const filtros = document.getElementById('fav-filtros');
        const limpar = document.getElementById('fav-limpar');
        const aviso = document.getElementById('fav-aviso');
        const busca = document.querySelector('.pesquisar .input');
        let receitas = [];
        let nivelAtual = 'todas';
        let termoAtual = '';

        try {
            [receitas] = await Promise.all([requisicao('/api/receitas'), carregarCurtidas()]);
        } catch (erro) {
            mostrarErro(grade, `${erro.message} Verifique se o servidor Node.js e o MySQL estão ativos.`);
            return;
        }

        if (!usuarioLogado) {
            vazio.querySelector('h2').textContent = 'Entre para ver suas receitas favoritadas';
            vazio.querySelector('p').textContent = 'Suas curtidas ficam salvas na sua conta.';
            const entrar = vazio.querySelector('a');
            entrar.href = urlLogin();
            entrar.textContent = 'Entrar';
            vazio.hidden = false;
            grade.hidden = true;
            return;
        }

        function desenhar() {
            const favoritas = receitas.filter((receita) => curtidas.has(String(receita.id)));
            const visiveis = favoritas.filter((receita) => {
                const combinaNivel = nivelAtual === 'todas' || slugDificuldade(receita.dificuldade) === nivelAtual;
                const texto = `${receita.nome_receita} ${receita.descricao || ''}`.toLocaleLowerCase('pt-BR');
                return combinaNivel && texto.includes(termoAtual);
            });

            grade.innerHTML = '';
            visiveis.forEach((receita) => {
                grade.appendChild(criarCard(receita, () => desenhar()));
            });

            contagem.textContent = favoritas.length
                ? `${favoritas.length} ${favoritas.length === 1 ? 'receita favoritada' : 'receitas favoritadas'}`
                : '';
            vazio.hidden = favoritas.length !== 0;
            filtros.hidden = favoritas.length === 0;
            limpar.hidden = favoritas.length === 0;
            semResultado.hidden = !(favoritas.length > 0 && visiveis.length === 0);
            grade.hidden = visiveis.length === 0;
        }

        filtros.addEventListener('click', (evento) => {
            const botao = evento.target.closest('button[data-nivel]');
            if (!botao) return;
            nivelAtual = botao.dataset.nivel;
            filtros.querySelectorAll('button[data-nivel]').forEach((item) => {
                item.setAttribute('aria-pressed', String(item === botao));
            });
            desenhar();
        });

        limpar.addEventListener('click', async () => {
            if (!window.confirm('Remover todas as receitas dos favoritos?')) return;
            limpar.disabled = true;
            try {
                await requisicao('/api/curtidas', { method: 'DELETE' });
                curtidas.clear();
                aviso.textContent = 'Todos os favoritos foram removidos.';
                desenhar();
            } catch (erro) {
                aviso.textContent = erro.message;
            } finally {
                limpar.disabled = false;
            }
        });

        if (busca) {
            busca.addEventListener('input', () => {
                termoAtual = busca.value.trim().toLocaleLowerCase('pt-BR');
                desenhar();
            });
        }

        desenhar();
    }

    const ICONE_USUARIO = '/assets/icons/icone-perfil.png';

    function formatarData(valor) {
        return valor ? new Date(valor).toLocaleString('pt-BR') : '';
    }

    // Monta um comentário. Quando o autor é o usuário logado, aparecem os botões Editar e Excluir.
    // "acoes" recebe o que fazer ao salvar a edição e ao excluir.
    function criarComentario(comentario, usuario, acoes) {
        const item = document.createElement('article');
        item.className = 'comentario';
        item.dataset.id = comentario.id;

        const cabecalho = document.createElement('div');
        cabecalho.className = 'comentario-cabecalho';

        const foto = document.createElement('img');
        foto.className = 'comentario-foto';
        foto.alt = '';
        foto.src = comentario.foto_usuario_url || ICONE_USUARIO;
        foto.addEventListener('error', () => { foto.src = ICONE_USUARIO; }, { once: true });

        const autor = document.createElement('strong');
        autor.textContent = comentario.nome_usuario;

        const data = document.createElement('small');
        data.textContent = formatarData(comentario.data_comentario);
        if (comentario.data_edicao) {
            data.textContent += ' (editado)';
            data.title = `Editado em ${formatarData(comentario.data_edicao)}`;
        }

        cabecalho.append(foto, autor, data);

        const texto = document.createElement('p');
        texto.textContent = comentario.conteudo;

        item.append(cabecalho, texto);

        const ehAutor = usuario && usuario.id === comentario.id_usuario;
        if (!ehAutor) return item;

        const botoes = document.createElement('div');
        botoes.className = 'comentario-acoes';

        const editar = document.createElement('button');
        editar.type = 'button';
        editar.textContent = 'Editar';

        const excluir = document.createElement('button');
        excluir.type = 'button';
        excluir.textContent = 'Excluir';
        excluir.className = 'perigo';

        botoes.append(editar, excluir);
        item.appendChild(botoes);

        // Troca o texto por uma caixa de edição com Salvar e Cancelar.
        editar.addEventListener('click', () => {
            const edicao = document.createElement('div');
            edicao.className = 'comentario-edicao';

            const campo = document.createElement('textarea');
            campo.maxLength = 500;
            campo.value = comentario.conteudo;
            campo.setAttribute('aria-label', 'Editar comentário');

            const aviso = document.createElement('p');
            aviso.className = 'form-mensagem';
            aviso.setAttribute('role', 'alert');

            const salvar = document.createElement('button');
            salvar.type = 'button';
            salvar.textContent = 'Salvar';

            const cancelar = document.createElement('button');
            cancelar.type = 'button';
            cancelar.textContent = 'Cancelar';

            const botoesEdicao = document.createElement('div');
            botoesEdicao.className = 'comentario-acoes';
            botoesEdicao.append(salvar, cancelar);

            edicao.append(campo, aviso, botoesEdicao);
            texto.replaceWith(edicao);
            botoes.hidden = true;
            campo.focus();

            function fechar() {
                edicao.replaceWith(texto);
                botoes.hidden = false;
            }

            cancelar.addEventListener('click', fechar);

            salvar.addEventListener('click', async () => {
                const conteudo = campo.value.trim();
                if (!conteudo) {
                    aviso.textContent = 'O comentário não pode ficar vazio.';
                    return;
                }
                salvar.disabled = true;
                cancelar.disabled = true;
                try {
                    await acoes.aoEditar(comentario.id, conteudo, item);
                } catch (erro) {
                    aviso.textContent = erro.message;
                    salvar.disabled = false;
                    cancelar.disabled = false;
                }
            });
        });

        excluir.addEventListener('click', async () => {
            if (!window.confirm('Excluir este comentário? Isso não pode ser desfeito.')) return;
            excluir.disabled = true;
            try {
                await acoes.aoExcluir(comentario.id, item);
            } catch (erro) {
                excluir.disabled = false;
                window.alert(erro.message);
            }
        });

        return item;
    }

    // Seção de comentários da página da receita: listar, publicar, editar e excluir.
    function iniciarComentarios(idReceita, comentariosIniciais, usuario) {
        const lista = document.getElementById('lista-comentarios');
        const formulario = document.getElementById('form-comentario');
        const campo = document.getElementById('conteudo-comentario');
        const avisoComentario = document.getElementById('mensagem-comentario');
        const avisoLogin = document.getElementById('aviso-login-comentario');

        // Comentar exige conta: sem login, o formulário dá lugar a um aviso com os links.
        function mostrarAvisoLogin() {
            formulario.hidden = true;
            avisoLogin.querySelector('.link-entrar').href = urlLogin();
            avisoLogin.querySelector('.link-cadastrar').href = urlLogin('cadastro');
            avisoLogin.hidden = false;
        }

        function mostrarVazioSeNecessario() {
            const vazio = lista.querySelector('.comentarios-vazio');
            const temComentario = lista.querySelector('.comentario') !== null;
            if (temComentario && vazio) vazio.remove();
            if (!temComentario && !vazio) {
                const aviso = document.createElement('p');
                aviso.className = 'comentarios-vazio';
                aviso.textContent = 'Ainda não há comentários para esta receita.';
                lista.appendChild(aviso);
            }
        }

        const acoes = {
            async aoEditar(idComentario, conteudo, elemento) {
                try {
                    const resultado = await requisicao(`/api/comentarios/${idComentario}`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ conteudo })
                    });
                    elemento.replaceWith(criarComentario(resultado.comentario, usuario, acoes));
                } catch (erro) {
                    if (erro.status === 401) irParaLogin();
                    throw erro;
                }
            },
            async aoExcluir(idComentario, elemento) {
                try {
                    await requisicao(`/api/comentarios/${idComentario}`, { method: 'DELETE' });
                    elemento.remove();
                    mostrarVazioSeNecessario();
                } catch (erro) {
                    if (erro.status === 401) irParaLogin();
                    throw erro;
                }
            }
        };

        lista.innerHTML = '';
        comentariosIniciais.forEach((comentario) => lista.appendChild(criarComentario(comentario, usuario, acoes)));
        mostrarVazioSeNecessario();

        if (!usuario) {
            mostrarAvisoLogin();
            return;
        }

        formulario.hidden = false;
        avisoLogin.hidden = true;

        formulario.addEventListener('submit', async (evento) => {
            evento.preventDefault();
            const botao = formulario.querySelector('button[type="submit"]');
            avisoComentario.textContent = '';
            botao.disabled = true;

            try {
                const resultado = await requisicao(`/api/receitas/${encodeURIComponent(idReceita)}/comentarios`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ conteudo: campo.value.trim() })
                });
                lista.prepend(criarComentario(resultado.comentario, usuario, acoes));
                mostrarVazioSeNecessario();
                campo.value = '';
            } catch (erro) {
                // A sessão pode ter expirado enquanto a pessoa escrevia.
                if (erro.status === 401) mostrarAvisoLogin();
                else avisoComentario.textContent = erro.message;
            } finally {
                botao.disabled = false;
            }
        });
    }

    async function iniciarDetalheReceita() {
        const container = document.getElementById('detalhe-receita');
        const parametros = new URLSearchParams(window.location.search);
        const id = parametros.get('id');
        const mensagem = document.getElementById('estado-receita');

        if (!id || !/^\d+$/.test(id)) {
            mensagem.textContent = 'Selecione uma receita na página inicial.';
            return;
        }

        try {
            const receita = await requisicao(`/api/receitas/${encodeURIComponent(id)}`);
            document.title = `Saborê - ${receita.nome_receita}`;
            mensagem.textContent = '';

            const imagem = document.getElementById('receita-imagem');
            imagem.src = imagemDaReceita(receita);
            imagem.alt = receita.nome_receita;

            document.getElementById('receita-titulo').textContent = receita.nome_receita;
            const descricao = document.getElementById('receita-descricao');
            descricao.textContent = receita.descricao || '';

            const info = document.getElementById('receita-info');
            info.innerHTML = '';
            [
                receita.nome_categoria,
                receita.tempo_preparo ? `⏳ ${receita.tempo_preparo} min` : 'Tempo não informado',
                receita.dificuldade || 'Dificuldade não informada'
            ].forEach((texto, indice) => {
                const item = document.createElement('li');
                item.textContent = texto;
                if (indice === 2) item.className = `complexidade ${slugDificuldade(receita.dificuldade)}`;
                info.appendChild(item);
            });
            if (receita.nome_autor) {
                const autor = document.createElement('li');
                autor.textContent = `Publicada por ${receita.nome_autor}`;
                info.appendChild(autor);
            }

            const listaIngredientes = document.getElementById('receita-ingredientes');
            listaIngredientes.innerHTML = '';
            receita.ingredientes.forEach((ingrediente) => {
                const item = document.createElement('li');
                const label = document.createElement('label');
                const checkbox = document.createElement('input');
                checkbox.type = 'checkbox';
                // Monta o texto mesmo quando falta a quantidade ou a unidade.
                const { descricao_ingrediente: nome, unidade_medida: unidade } = ingrediente;
                const quantidade = ingrediente.quantidade === null
                    ? ''
                    : Number(ingrediente.quantidade).toLocaleString('pt-BR');
                let texto = nome;
                if (quantidade && unidade) texto = `${quantidade} ${unidade} de ${nome}`;
                else if (quantidade) texto = `${quantidade} ${nome}`;
                else if (unidade) texto = `${nome} (${unidade})`;
                label.append(checkbox, document.createTextNode(texto));
                item.appendChild(label);
                listaIngredientes.appendChild(item);
            });

            const passos = document.getElementById('receita-passos');
            passos.innerHTML = '';
            const textoPreparo = (receita.modo_preparo || '').trim();
            const etapas = textoPreparo
                ? textoPreparo.split(/\r?\n+/).map((linha) => linha.trim()).filter(Boolean)
                : [];
            if (etapas.length === 0 && textoPreparo) etapas.push(textoPreparo);
            if (etapas.length === 0) etapas.push('O modo de preparo ainda não foi cadastrado.');
            etapas.forEach((etapa) => {
                const item = document.createElement('li');
                const paragrafo = document.createElement('p');
                paragrafo.textContent = etapa;
                item.appendChild(paragrafo);
                passos.appendChild(item);
            });

            iniciarComentarios(id, receita.comentarios, await obterUsuario());
        } catch (erro) {
            mensagem.textContent = erro.message;
        }
    }


    // ---------- Foto de perfil ----------

    // Corta a foto no centro em formato quadrado, reduz para 256x256 e devolve um JPEG em base64.
    async function prepararFotoPerfil(arquivo) {
        const original = await createImageBitmap(arquivo).catch(() => {
            throw new Error('Não foi possível ler a foto. Use um arquivo JPG, PNG ou WEBP.');
        });
        const lado = Math.min(original.width, original.height);
        const tela = document.createElement('canvas');
        tela.width = 256;
        tela.height = 256;
        const contexto = tela.getContext('2d');
        contexto.fillStyle = '#fff';
        contexto.fillRect(0, 0, 256, 256);
        contexto.drawImage(
            original,
            (original.width - lado) / 2, (original.height - lado) / 2, lado, lado,
            0, 0, 256, 256
        );
        return tela.toDataURL('image/jpeg', 0.85).split(',')[1];
    }

    // Troca o ícone padrão pela foto (ou volta para o ícone quando não houver foto).
    function aplicarFotoPerfil(fotoUrl) {
        document.querySelectorAll('.dropdown-user .dropdown-btn img').forEach((img) => {
            if (!img.dataset.iconePadrao) img.dataset.iconePadrao = img.getAttribute('src');

            if (fotoUrl) {
                img.src = fotoUrl;
                img.classList.add('foto-perfil');
                img.alt = 'Sua foto de perfil';
                img.addEventListener('error', () => aplicarFotoPerfil(null), { once: true });
            } else {
                img.src = img.dataset.iconePadrao;
                img.classList.remove('foto-perfil');
                img.alt = 'Perfil';
            }
        });
    }

    // Campo de arquivo escondido, aberto pelo item "Alterar foto de perfil" do menu.
    function criarSeletorDeFoto(aoSalvar) {
        const seletor = document.createElement('input');
        seletor.type = 'file';
        seletor.accept = 'image/jpeg,image/png,image/webp';
        seletor.hidden = true;
        document.body.appendChild(seletor);

        seletor.addEventListener('change', async () => {
            const arquivo = seletor.files[0];
            seletor.value = '';
            if (!arquivo) return;

            try {
                const foto = await prepararFotoPerfil(arquivo);
                const dados = await requisicao('/api/usuarios/me/foto', {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ foto })
                });
                aoSalvar(dados.foto_url);
            } catch (erro) {
                if (erro.status === 401) irParaLogin();
                else window.alert(erro.message);
            }
        });

        return seletor;
    }

    async function iniciarMenuConta() {
        const menus = document.querySelectorAll('.dropdown-user');
        if (menus.length === 0) return;

        // A ausência de sessão não impede a navegação pública.
        const usuario = await obterUsuario();
        if (!usuario) return;
        const dados = { usuario };

        let fotoAtual = dados.usuario.foto_url;
        aplicarFotoPerfil(fotoAtual);

        function montarMenus() {
            menus.forEach((menu) => {
                const botaoMenu = menu.querySelector('.dropdown-btn');
                if (botaoMenu) botaoMenu.setAttribute('aria-label', 'Sua conta');

                const conteudo = menu.querySelector('.dropdown-content-user');
                if (!conteudo) return;
                conteudo.innerHTML = '';

                const saudacao = document.createElement('a');
                saudacao.href = '#';
                saudacao.textContent = `Olá, ${dados.usuario.nome}`;
                saudacao.addEventListener('click', (evento) => evento.preventDefault());

                const publicar = document.createElement('a');
                publicar.href = '/publicar.html';
                publicar.textContent = 'Publicar receita';

                const alterarFoto = document.createElement('a');
                alterarFoto.href = '#';
                alterarFoto.textContent = fotoAtual ? 'Trocar foto de perfil' : 'Adicionar foto de perfil';
                alterarFoto.addEventListener('click', (evento) => {
                    evento.preventDefault();
                    seletor.click();
                });

                const itens = [saudacao, publicar, alterarFoto];

                if (fotoAtual) {
                    const removerFoto = document.createElement('a');
                    removerFoto.href = '#';
                    removerFoto.textContent = 'Remover foto de perfil';
                    removerFoto.addEventListener('click', async (evento) => {
                        evento.preventDefault();
                        if (!window.confirm('Remover sua foto de perfil?')) return;
                        try {
                            await requisicao('/api/usuarios/me/foto', { method: 'DELETE' });
                            atualizarFoto(null);
                        } catch (erro) {
                            window.alert(erro.message);
                        }
                    });
                    itens.push(removerFoto);
                }

                const sair = document.createElement('a');
                sair.href = '#';
                sair.textContent = 'Sair';
                sair.addEventListener('click', async (evento) => {
                    evento.preventDefault();
                    try {
                        await requisicao('/api/auth/logout', { method: 'POST' });
                        window.location.reload();
                    } catch (erro) {
                        window.alert(erro.message);
                    }
                });
                itens.push(sair);

                conteudo.append(...itens);
            });
        }

        function atualizarFoto(novaUrl) {
            fotoAtual = novaUrl;
            aplicarFotoPerfil(fotoAtual);
            montarMenus(); // atualiza o texto "Adicionar/Trocar" e o item "Remover"
        }

        const seletor = criarSeletorDeFoto(atualizarFoto);
        montarMenus();
    }

    document.addEventListener('DOMContentLoaded', () => {
        if (document.getElementById('receitas')) iniciarPaginaInicial();
        if (document.getElementById('lista-favoritas')) iniciarFavoritos();
        if (document.getElementById('detalhe-receita')) iniciarDetalheReceita();
        iniciarMenuConta();
    });
})();