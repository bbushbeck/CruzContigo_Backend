RENAME TABLE `tarea_cuidado` TO `tarea_cuidado_legacy`;

CREATE TABLE IF NOT EXISTS `tarea_cuidado` (
  `id` CHAR(36) NOT NULL,
  `persona_id` CHAR(36) NOT NULL,
  `tipo` ENUM('tarea', 'turno') NOT NULL DEFAULT 'tarea',
  `titulo` VARCHAR(120) NOT NULL,
  `detalle` VARCHAR(1000) NULL,
  `responsable_id` CHAR(36) NULL,
  `inicio` DATETIME(3) NOT NULL,
  `fin` DATETIME(3) NULL,
  `estado` ENUM('pendiente', 'en_curso', 'hecha') NOT NULL DEFAULT 'pendiente',
  `creado_por` CHAR(36) NOT NULL,
  `creado_en` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `actualizado_por` CHAR(36) NULL,
  `actualizado_en` DATETIME(3) NULL,
  PRIMARY KEY (`id`),
  INDEX `tarea_cuidado_persona_id_inicio_idx` (`persona_id`, `inicio`),
  INDEX `tarea_cuidado_responsable_id_idx` (`responsable_id`),
  CONSTRAINT `tarea_cuidado_persona_id_fkey` FOREIGN KEY (`persona_id`)
    REFERENCES `persona_cuidada` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
