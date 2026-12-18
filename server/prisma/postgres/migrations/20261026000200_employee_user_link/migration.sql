-- Employee-to-login links are created only after an Owner confirms a match.
ALTER TABLE "employees" ADD COLUMN "userId" INTEGER;
CREATE UNIQUE INDEX "employees_userId_key" ON "employees"("userId");
ALTER TABLE "employees"
  ADD CONSTRAINT "employees_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
