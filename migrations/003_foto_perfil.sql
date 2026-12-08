-- Execute UMA vez em um banco "sabore" que já existe.
USE sabore;

-- Foto de perfil do usuário. foto_atualizada serve para o navegador
-- buscar a foto nova assim que ela for trocada (evita cache antigo).
ALTER TABLE Usuario
    ADD COLUMN foto MEDIUMBLOB NULL,
    ADD COLUMN foto_atualizada DATETIME NULL;
