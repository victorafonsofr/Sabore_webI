-- Execute UMA vez em um banco "sabore" que já existe.
USE sabore;

-- Guarda quando o comentário foi editado pela última vez (NULL = nunca editado),
-- para o site mostrar "(editado)" ao lado da data.
ALTER TABLE Comentarios
    ADD COLUMN data_edicao DATETIME NULL;
