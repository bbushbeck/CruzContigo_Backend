CREATE TABLE IF NOT EXISTS `alerta_ayuda` (
  `id` CHAR(36) NOT NULL,
  `persona_id` CHAR(36) NOT NULL,
  `creada_por` CHAR(36) NOT NULL,
  `destino` ENUM('emergencias', 'cruz_roja', 'persona', 'contacto') NOT NULL,
  `detalle` VARCHAR(120) NULL,
  `latitud` DECIMAL(9, 6) NULL,
  `longitud` DECIMAL(9, 6) NULL,
  `precision` INT NULL,
  `estado` ENUM('enviada', 'atendida') NOT NULL DEFAULT 'enviada',
  `atendida_por` CHAR(36) NULL,
  `atendida_en` DATETIME(3) NULL,
  `creado_en` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  INDEX `alerta_ayuda_persona_id_creado_en_idx` (`persona_id`, `creado_en`),
  CONSTRAINT `alerta_ayuda_persona_id_fkey` FOREIGN KEY (`persona_id`)
    REFERENCES `persona_cuidada` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
