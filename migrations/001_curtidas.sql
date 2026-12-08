-- Execute UMA vez em um banco "sabore" que já existe.
USE sabore;

CREATE TABLE IF NOT EXISTS Curtidas (
    id INT PRIMARY KEY AUTO_INCREMENT,
    id_usuario INT NOT NULL,
    id_receita INT NOT NULL,
    data_curtida DATE,
    FOREIGN KEY (id_usuario) REFERENCES Usuario(id),
    FOREIGN KEY (id_receita) REFERENCES Receitas(id)
);

-- Remove curtidas repetidas (mantém a mais antiga) antes de criar a restrição.
DELETE repetida FROM Curtidas repetida
INNER JOIN Curtidas original
    ON original.id_usuario = repetida.id_usuario
   AND original.id_receita = repetida.id_receita
   AND original.id < repetida.id;

-- Cada usuário só pode curtir a mesma receita uma vez.
ALTER TABLE Curtidas
    ADD CONSTRAINT uk_curtida_usuario_receita UNIQUE (id_usuario, id_receita);
