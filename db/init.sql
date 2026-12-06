-- Runs only when the postgres volume is empty: create the application database.
-- Tables are created by db/schema.sql (db-migrate service) so schema changes also reach existing volumes.
CREATE DATABASE ews;
