-- Execute UMA vez em um banco "sabore" que já existe.
USE sabore;

-- Autor da receita. Fica NULL nas receitas de demonstração.
ALTER TABLE Receitas
    ADD COLUMN id_usuario INT NULL,
    ADD CONSTRAINT fk_receita_usuario FOREIGN KEY (id_usuario) REFERENCES Usuario(id);

-- BLOB aceita só 64 KB; MEDIUMBLOB comporta as fotos enviadas.
ALTER TABLE Receitas MODIFY imagem MEDIUMBLOB;
