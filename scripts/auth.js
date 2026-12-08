(function () {
    'use strict';

    async function enviar(url, dados) {
        const resposta = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify(dados)
        });
        const resultado = await resposta.json();
        if (!resposta.ok) throw new Error(resultado.erro || 'Não foi possível concluir a operação.');
        return resultado;
    }

    // Para onde ir depois de entrar: a página de origem (?voltar=) ou a inicial.
    // Só aceita caminhos internos, para ninguém usar o link para mandar o usuário a outro site.
    const voltar = new URLSearchParams(window.location.search).get('voltar');
    const destino = voltar && voltar.startsWith('/') && !voltar.startsWith('//') && !voltar.includes('\\')
        ? voltar
        : '/index.html';

    // Mantém o ?voltar= ao alternar entre login e cadastro.
    if (voltar) {
        document.querySelectorAll('a[href="/cadastro.html"], a[href="/login.html"]').forEach((link) => {
            link.href = `${link.getAttribute('href')}?voltar=${encodeURIComponent(destino)}`;
        });
    }

    const formularioLogin = document.getElementById('form-login');
    if (formularioLogin) {
        formularioLogin.addEventListener('submit', async (evento) => {
            evento.preventDefault();
            const mensagem = document.getElementById('mensagem-formulario');
            const botao = formularioLogin.querySelector('button[type="submit"]');
            mensagem.textContent = '';
            botao.disabled = true;

            try {
                await enviar('/api/auth/login', {
                    email: document.getElementById('email').value.trim(),
                    senha: document.getElementById('senha').value
                });
                window.location.href = destino;
            } catch (erro) {
                mensagem.textContent = erro.message;
            } finally {
                botao.disabled = false;
            }
        });
    }

    const formularioCadastro = document.getElementById('form-cadastro');
    if (formularioCadastro) {
        formularioCadastro.addEventListener('submit', async (evento) => {
            evento.preventDefault();
            const mensagem = document.getElementById('mensagem-formulario');
            const botao = formularioCadastro.querySelector('button[type="submit"]');
            const senha = document.getElementById('senha').value;
            const confirmacao = document.getElementById('confirmar-senha').value;
            mensagem.textContent = '';

            if (senha !== confirmacao) {
                mensagem.textContent = 'As senhas não coincidem.';
                return;
            }

            botao.disabled = true;
            try {
                await enviar('/api/auth/cadastro', {
                    nome: document.getElementById('nome').value.trim(),
                    email: document.getElementById('email').value.trim(),
                    senha,
                    data_nasc: document.getElementById('data-nasc').value || null,
                    descricao: document.getElementById('descricao').value.trim() || null
                });
                window.location.href = destino;
            } catch (erro) {
                mensagem.textContent = erro.message;
            } finally {
                botao.disabled = false;
            }
        });
    }
})();