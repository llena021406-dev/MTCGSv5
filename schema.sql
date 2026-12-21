-- MTCGS portal database. Optional: the server creates all of this by itself on first start.
-- Open this file in MySQL Workbench and run it (lightning bolt) if you want to set it up by hand.

CREATE DATABASE IF NOT EXISTS mtcgs CHARACTER SET utf8mb4;
USE mtcgs;

CREATE TABLE IF NOT EXISTS gcash_payments (
  intent_id   VARCHAR(64)   NOT NULL PRIMARY KEY,
  reference   VARCHAR(120)  NULL,
  student_id  VARCHAR(64)   NULL,
  amount      DECIMAL(12,2) NULL,
  state       VARCHAR(16)   NOT NULL DEFAULT 'pending',   -- pending | paid | failed | expired
  payment_id  VARCHAR(64)   NULL,
  reason      VARCHAR(255)  NULL,
  expires_at  BIGINT        NULL,                         -- ms since 1970
  created_at  BIGINT        NOT NULL,
  updated_at  BIGINT        NOT NULL,
  KEY idx_gcash_payments_student (student_id),
  KEY idx_gcash_payments_state (state)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS app_data (      -- every portal record, one row per key (JSON text)
  k          VARCHAR(150) NOT NULL PRIMARY KEY,
  v          LONGTEXT     NOT NULL,
  updated_at BIGINT       NOT NULL,
  KEY idx_app_data_updated (updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS app_files (     -- uploaded photos and PDFs
  id         VARCHAR(100) NOT NULL PRIMARY KEY,
  meta       TEXT         NOT NULL,
  data       LONGBLOB     NOT NULL,
  created_at BIGINT       NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
