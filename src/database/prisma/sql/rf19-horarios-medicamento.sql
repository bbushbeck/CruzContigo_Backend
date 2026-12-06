ALTER TABLE `medicamento`
  MODIFY COLUMN `horario` VARCHAR(120) NULL,
  ADD COLUMN `zona_horaria` VARCHAR(40) NULL AFTER `horario`;
