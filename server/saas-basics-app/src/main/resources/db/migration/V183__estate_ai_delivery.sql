-- A resolved supplier dispute cannot stand in for delivering an answer to an adviser.
ALTER TABLE plat_estate_usage_event ADD UNIQUE KEY uq_estate_proof (evidence);
ALTER TABLE plat_estate_usage_job
 ADD COLUMN result_cipher MEDIUMTEXT NULL,
 ADD COLUMN result_scope CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
 ADD COLUMN result_until DATETIME(3) NULL,
 ADD KEY ix_estate_result_retention(result_until);
