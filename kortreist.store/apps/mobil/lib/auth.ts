// Re-eksportflate (WEB-T01/MOB-T04): logikken bor i @kortreist/core.
// Side-effekt-importen under sørger for at mobil-klienten (opprettet via
// lagSupabaseKlient med AsyncStorage-adapter, kanon §18.4-G2) er registrert
// som aktiv klient FØR noen core/auth-funksjon kalles.
import "./supabase";

export * from "@kortreist/core/auth";
