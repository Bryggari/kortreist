export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      anmeldelse: {
        Row: {
          bruker_id: string
          id: string
          opprettet: string
          parti_id: string | null
          produkt_id: string | null
          rating: number
          tekst: string | null
          verifisert_kjoper: boolean
        }
        Insert: {
          bruker_id: string
          id?: string
          opprettet?: string
          parti_id?: string | null
          produkt_id?: string | null
          rating: number
          tekst?: string | null
          verifisert_kjoper?: boolean
        }
        Update: {
          bruker_id?: string
          id?: string
          opprettet?: string
          parti_id?: string | null
          produkt_id?: string | null
          rating?: number
          tekst?: string | null
          verifisert_kjoper?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "anmeldelse_bruker_id_fkey"
            columns: ["bruker_id"]
            isOneToOne: false
            referencedRelation: "bruker"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anmeldelse_parti_id_fkey"
            columns: ["parti_id"]
            isOneToOne: false
            referencedRelation: "parti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anmeldelse_produkt_id_fkey"
            columns: ["produkt_id"]
            isOneToOne: false
            referencedRelation: "produkt"
            referencedColumns: ["id"]
          },
        ]
      }
      betaling: {
        Row: {
          avrunding_til_stiftelse: number
          belop: number
          id: string
          leveringsgebyr: number
          metode: string
          opprettet: string
          ordre_id: string
          spread: number
          status: string
          take_rate: number
        }
        Insert: {
          avrunding_til_stiftelse?: number
          belop: number
          id?: string
          leveringsgebyr?: number
          metode?: string
          opprettet?: string
          ordre_id: string
          spread?: number
          status?: string
          take_rate?: number
        }
        Update: {
          avrunding_til_stiftelse?: number
          belop?: number
          id?: string
          leveringsgebyr?: number
          metode?: string
          opprettet?: string
          ordre_id?: string
          spread?: number
          status?: string
          take_rate?: number
        }
        Relationships: [
          {
            foreignKeyName: "betaling_ordre_id_fkey"
            columns: ["ordre_id"]
            isOneToOne: false
            referencedRelation: "ordre"
            referencedColumns: ["id"]
          },
        ]
      }
      bruker: {
        Row: {
          auth_user_id: string
          er_seed: boolean
          id: string
          medlem_siden: string
          opprettet: string
          rolle: string[]
          samtykker: Json
        }
        Insert: {
          auth_user_id: string
          er_seed?: boolean
          id?: string
          medlem_siden?: string
          opprettet?: string
          rolle?: string[]
          samtykker?: Json
        }
        Update: {
          auth_user_id?: string
          er_seed?: boolean
          id?: string
          medlem_siden?: string
          opprettet?: string
          rolle?: string[]
          samtykker?: Json
        }
        Relationships: []
      }
      epost_utboks: {
        Row: {
          adapter_melding_id: string | null
          adapter_status: string
          bruker_id: string
          emne: string
          id: string
          innhold_html: string
          innhold_tekst: string
          mottaker: string
          opprettet: string
          ordre_id: string
          type: string
        }
        Insert: {
          adapter_melding_id?: string | null
          adapter_status?: string
          bruker_id: string
          emne: string
          id?: string
          innhold_html: string
          innhold_tekst: string
          mottaker: string
          opprettet?: string
          ordre_id: string
          type?: string
        }
        Update: {
          adapter_melding_id?: string | null
          adapter_status?: string
          bruker_id?: string
          emne?: string
          id?: string
          innhold_html?: string
          innhold_tekst?: string
          mottaker?: string
          opprettet?: string
          ordre_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "epost_utboks_bruker_id_fkey"
            columns: ["bruker_id"]
            isOneToOne: false
            referencedRelation: "bruker"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "epost_utboks_ordre_id_fkey"
            columns: ["ordre_id"]
            isOneToOne: false
            referencedRelation: "ordre"
            referencedColumns: ["id"]
          },
        ]
      }
      esg_proveny_dok: {
        Row: {
          b2b_ordre_id: string | null
          csrd_felter: Json
          generert: string
          id: string
          opphavsdata: Json
          periode: unknown
          svinn_redusert: number | null
        }
        Insert: {
          b2b_ordre_id?: string | null
          csrd_felter?: Json
          generert?: string
          id?: string
          opphavsdata?: Json
          periode?: unknown
          svinn_redusert?: number | null
        }
        Update: {
          b2b_ordre_id?: string | null
          csrd_felter?: Json
          generert?: string
          id?: string
          opphavsdata?: Json
          periode?: unknown
          svinn_redusert?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "esg_proveny_dok_b2b_ordre_id_fkey"
            columns: ["b2b_ordre_id"]
            isOneToOne: false
            referencedRelation: "ordre"
            referencedColumns: ["id"]
          },
        ]
      }
      favoritt: {
        Row: {
          bruker_id: string
          id: string
          opprettet: string
          produkt_id: string | null
          produsent_id: string | null
        }
        Insert: {
          bruker_id?: string
          id?: string
          opprettet?: string
          produkt_id?: string | null
          produsent_id?: string | null
        }
        Update: {
          bruker_id?: string
          id?: string
          opprettet?: string
          produkt_id?: string | null
          produsent_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "favoritt_bruker_id_fkey"
            columns: ["bruker_id"]
            isOneToOne: false
            referencedRelation: "bruker"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "favoritt_produkt_id_fkey"
            columns: ["produkt_id"]
            isOneToOne: false
            referencedRelation: "produkt"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "favoritt_produsent_id_fkey"
            columns: ["produsent_id"]
            isOneToOne: false
            referencedRelation: "produsent"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "favoritt_produsent_id_fkey"
            columns: ["produsent_id"]
            isOneToOne: false
            referencedRelation: "produsent_katalog"
            referencedColumns: ["id"]
          },
        ]
      }
      haccp: {
        Row: {
          id: string
          levering_id: string | null
          parti_id: string | null
          signatur: string | null
          temp_sone: string
          tidsstempel: string
        }
        Insert: {
          id?: string
          levering_id?: string | null
          parti_id?: string | null
          signatur?: string | null
          temp_sone: string
          tidsstempel?: string
        }
        Update: {
          id?: string
          levering_id?: string | null
          parti_id?: string | null
          signatur?: string | null
          temp_sone?: string
          tidsstempel?: string
        }
        Relationships: [
          {
            foreignKeyName: "haccp_levering_id_fkey"
            columns: ["levering_id"]
            isOneToOne: false
            referencedRelation: "levering"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "haccp_parti_id_fkey"
            columns: ["parti_id"]
            isOneToOne: false
            referencedRelation: "parti"
            referencedColumns: ["id"]
          },
        ]
      }
      kurv: {
        Row: {
          adresse: string | null
          avvik_aksept: Json | null
          forbruker_id: string
          hentepunkt: string | null
          id: string
          leveringsvalg: string
          linjer: Json
          opprettet: string
          status: string
          terskel_bekreftelse: Json | null
          voucher_id: string | null
        }
        Insert: {
          adresse?: string | null
          avvik_aksept?: Json | null
          forbruker_id: string
          hentepunkt?: string | null
          id?: string
          leveringsvalg?: string
          linjer?: Json
          opprettet?: string
          status?: string
          terskel_bekreftelse?: Json | null
          voucher_id?: string | null
        }
        Update: {
          adresse?: string | null
          avvik_aksept?: Json | null
          forbruker_id?: string
          hentepunkt?: string | null
          id?: string
          leveringsvalg?: string
          linjer?: Json
          opprettet?: string
          status?: string
          terskel_bekreftelse?: Json | null
          voucher_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "kurv_forbruker_id_fkey"
            columns: ["forbruker_id"]
            isOneToOne: false
            referencedRelation: "bruker"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kurv_voucher_fk"
            columns: ["voucher_id"]
            isOneToOne: false
            referencedRelation: "voucher"
            referencedColumns: ["id"]
          },
        ]
      }
      levering: {
        Row: {
          bekreftelse: string | null
          id: string
          offline_synk_flagg: boolean
          opprettet: string
          ordre_id: string
          rute_id: string | null
          status: string
          tidspunkt: string | null
        }
        Insert: {
          bekreftelse?: string | null
          id?: string
          offline_synk_flagg?: boolean
          opprettet?: string
          ordre_id: string
          rute_id?: string | null
          status?: string
          tidspunkt?: string | null
        }
        Update: {
          bekreftelse?: string | null
          id?: string
          offline_synk_flagg?: boolean
          opprettet?: string
          ordre_id?: string
          rute_id?: string | null
          status?: string
          tidspunkt?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "levering_ordre_id_fkey"
            columns: ["ordre_id"]
            isOneToOne: false
            referencedRelation: "ordre"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "levering_rute_id_fkey"
            columns: ["rute_id"]
            isOneToOne: false
            referencedRelation: "rute"
            referencedColumns: ["id"]
          },
        ]
      }
      nedslagsfelt: {
        Row: {
          id: string
          kommuner: string[]
          kopano_partner: string | null
          navn: string
          opprettet: string
          postnr_prefiks: string[]
          radius_km: number | null
          region: string | null
          senterpunkt: unknown
        }
        Insert: {
          id?: string
          kommuner?: string[]
          kopano_partner?: string | null
          navn: string
          opprettet?: string
          postnr_prefiks?: string[]
          radius_km?: number | null
          region?: string | null
          senterpunkt?: unknown
        }
        Update: {
          id?: string
          kommuner?: string[]
          kopano_partner?: string | null
          navn?: string
          opprettet?: string
          postnr_prefiks?: string[]
          radius_km?: number | null
          region?: string | null
          senterpunkt?: unknown
        }
        Relationships: []
      }
      nyhetsbrev_pamelding: {
        Row: {
          avmeldt_tidspunkt: string | null
          bekreftelsestoken: string
          bekreftet_tidspunkt: string | null
          epost: string
          id: string
          opprettet: string
          samtykke_tekst: string
          samtykke_tidspunkt: string
          status: string
        }
        Insert: {
          avmeldt_tidspunkt?: string | null
          bekreftelsestoken?: string
          bekreftet_tidspunkt?: string | null
          epost: string
          id?: string
          opprettet?: string
          samtykke_tekst: string
          samtykke_tidspunkt?: string
          status?: string
        }
        Update: {
          avmeldt_tidspunkt?: string | null
          bekreftelsestoken?: string
          bekreftet_tidspunkt?: string | null
          epost?: string
          id?: string
          opprettet?: string
          samtykke_tekst?: string
          samtykke_tidspunkt?: string
          status?: string
        }
        Relationships: []
      }
      ordre: {
        Row: {
          avrunding_til_stiftelse: number
          b2b_avtale_id: string | null
          belop_brutto: number
          id: string
          kurv_id: string | null
          leveringsgebyr: number
          opprettet: string
          rute_id: string | null
          status: string
          terskel_bekreftelse: Json | null
          type: string
          voucher_rabatt: number
        }
        Insert: {
          avrunding_til_stiftelse?: number
          b2b_avtale_id?: string | null
          belop_brutto?: number
          id?: string
          kurv_id?: string | null
          leveringsgebyr?: number
          opprettet?: string
          rute_id?: string | null
          status?: string
          terskel_bekreftelse?: Json | null
          type: string
          voucher_rabatt?: number
        }
        Update: {
          avrunding_til_stiftelse?: number
          b2b_avtale_id?: string | null
          belop_brutto?: number
          id?: string
          kurv_id?: string | null
          leveringsgebyr?: number
          opprettet?: string
          rute_id?: string | null
          status?: string
          terskel_bekreftelse?: Json | null
          type?: string
          voucher_rabatt?: number
        }
        Relationships: [
          {
            foreignKeyName: "ordre_kurv_id_fkey"
            columns: ["kurv_id"]
            isOneToOne: false
            referencedRelation: "kurv"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordre_rute_fk"
            columns: ["rute_id"]
            isOneToOne: false
            referencedRelation: "rute"
            referencedColumns: ["id"]
          },
        ]
      }
      ordrelinje: {
        Row: {
          angrerett_status: string | null
          avvik_akseptert: Json | null
          enhetspris: number
          id: string
          linjetype: string
          mengde: number
          mva_sats: number
          opprettet: string
          ordre_id: string
          parti_id: string | null
          produsent_id: string | null
          refundert_mengde: number
          selger_av_rekord: string
          spread_belop: number | null
          take_rate_belop: number | null
          terskel_bekreftet: Json | null
        }
        Insert: {
          angrerett_status?: string | null
          avvik_akseptert?: Json | null
          enhetspris: number
          id?: string
          linjetype: string
          mengde: number
          mva_sats: number
          opprettet?: string
          ordre_id: string
          parti_id?: string | null
          produsent_id?: string | null
          refundert_mengde?: number
          selger_av_rekord: string
          spread_belop?: number | null
          take_rate_belop?: number | null
          terskel_bekreftet?: Json | null
        }
        Update: {
          angrerett_status?: string | null
          avvik_akseptert?: Json | null
          enhetspris?: number
          id?: string
          linjetype?: string
          mengde?: number
          mva_sats?: number
          opprettet?: string
          ordre_id?: string
          parti_id?: string | null
          produsent_id?: string | null
          refundert_mengde?: number
          selger_av_rekord?: string
          spread_belop?: number | null
          take_rate_belop?: number | null
          terskel_bekreftet?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "ordrelinje_ordre_id_fkey"
            columns: ["ordre_id"]
            isOneToOne: false
            referencedRelation: "ordre"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordrelinje_parti_id_fkey"
            columns: ["parti_id"]
            isOneToOne: false
            referencedRelation: "parti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordrelinje_produsent_id_fkey"
            columns: ["produsent_id"]
            isOneToOne: false
            referencedRelation: "produsent"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ordrelinje_produsent_id_fkey"
            columns: ["produsent_id"]
            isOneToOne: false
            referencedRelation: "produsent_katalog"
            referencedColumns: ["id"]
          },
        ]
      }
      parti: {
        Row: {
          haccp_data: Json
          hentested: string | null
          holdbarhet: string | null
          hoste_pakkedato: string | null
          id: string
          kvalitetsklasse: string
          lokasjon_geo: unknown
          mengde_reservert: number
          mengde_tilgjengelig: number
          merking_navn: string | null
          merking_opphav: string | null
          merking_produsent: string | null
          opprettet: string
          ordinaer_pris: number | null
          pris_grunnlag: number | null
          produkt_id: string
          proveny_andel: number
          rescue_story: string | null
          selger_av_rekord: string
          sporings_id: string
          spread_grunnlag: number | null
          status: string
          version: number
        }
        Insert: {
          haccp_data?: Json
          hentested?: string | null
          holdbarhet?: string | null
          hoste_pakkedato?: string | null
          id?: string
          kvalitetsklasse: string
          lokasjon_geo?: unknown
          mengde_reservert?: number
          mengde_tilgjengelig: number
          merking_navn?: string | null
          merking_opphav?: string | null
          merking_produsent?: string | null
          opprettet?: string
          ordinaer_pris?: number | null
          pris_grunnlag?: number | null
          produkt_id: string
          proveny_andel?: number
          rescue_story?: string | null
          selger_av_rekord: string
          sporings_id: string
          spread_grunnlag?: number | null
          status?: string
          version?: number
        }
        Update: {
          haccp_data?: Json
          hentested?: string | null
          holdbarhet?: string | null
          hoste_pakkedato?: string | null
          id?: string
          kvalitetsklasse?: string
          lokasjon_geo?: unknown
          mengde_reservert?: number
          mengde_tilgjengelig?: number
          merking_navn?: string | null
          merking_opphav?: string | null
          merking_produsent?: string | null
          opprettet?: string
          ordinaer_pris?: number | null
          pris_grunnlag?: number | null
          produkt_id?: string
          proveny_andel?: number
          rescue_story?: string | null
          selger_av_rekord?: string
          sporings_id?: string
          spread_grunnlag?: number | null
          status?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "parti_produkt_id_fkey"
            columns: ["produkt_id"]
            isOneToOne: false
            referencedRelation: "produkt"
            referencedColumns: ["id"]
          },
        ]
      }
      produkt: {
        Row: {
          allergener: string[]
          beskrivelse: string | null
          bilde_meta: Json
          bilde_url: string | null
          dyrevelferd: string | null
          enhet: string
          id: string
          juridisk_status: Json | null
          kategori: string
          modning: string | null
          naering: Json
          navn: string
          oppbevaring: string | null
          opphavshistorie: string | null
          opprettet: string
          opprinnelse: string | null
          produksjonsmetode: string | null
          produsent_id: string
          rase: string | null
          velferd: Json
        }
        Insert: {
          allergener?: string[]
          beskrivelse?: string | null
          bilde_meta?: Json
          bilde_url?: string | null
          dyrevelferd?: string | null
          enhet: string
          id?: string
          juridisk_status?: Json | null
          kategori: string
          modning?: string | null
          naering?: Json
          navn: string
          oppbevaring?: string | null
          opphavshistorie?: string | null
          opprettet?: string
          opprinnelse?: string | null
          produksjonsmetode?: string | null
          produsent_id: string
          rase?: string | null
          velferd?: Json
        }
        Update: {
          allergener?: string[]
          beskrivelse?: string | null
          bilde_meta?: Json
          bilde_url?: string | null
          dyrevelferd?: string | null
          enhet?: string
          id?: string
          juridisk_status?: Json | null
          kategori?: string
          modning?: string | null
          naering?: Json
          navn?: string
          oppbevaring?: string | null
          opphavshistorie?: string | null
          opprettet?: string
          opprinnelse?: string | null
          produksjonsmetode?: string | null
          produsent_id?: string
          rase?: string | null
          velferd?: Json
        }
        Relationships: [
          {
            foreignKeyName: "produkt_produsent_id_fkey"
            columns: ["produsent_id"]
            isOneToOne: false
            referencedRelation: "produsent"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "produkt_produsent_id_fkey"
            columns: ["produsent_id"]
            isOneToOne: false
            referencedRelation: "produsent_katalog"
            referencedColumns: ["id"]
          },
        ]
      }
      produsent: {
        Row: {
          bilde_url: string | null
          bruker_id: string
          epost: string | null
          er_seed: boolean
          grunnlagt: string | null
          historie: string | null
          id: string
          kontaktperson: string | null
          kvalitetsklasse_tillatelser: string[]
          lokasjon_geo: unknown
          matrikkel: string | null
          mattilsynet_registrert: boolean
          medlem_siden: string
          naeringsdrivende_erklaering: Json | null
          navn: string
          nedslagsfelt_id: string | null
          opprettet: string
          orgnr: string | null
          reko_ring: string | null
          status: string
          sted: string | null
          tags: string[]
          telefon: string | null
        }
        Insert: {
          bilde_url?: string | null
          bruker_id: string
          epost?: string | null
          er_seed?: boolean
          grunnlagt?: string | null
          historie?: string | null
          id?: string
          kontaktperson?: string | null
          kvalitetsklasse_tillatelser?: string[]
          lokasjon_geo?: unknown
          matrikkel?: string | null
          mattilsynet_registrert?: boolean
          medlem_siden?: string
          naeringsdrivende_erklaering?: Json | null
          navn: string
          nedslagsfelt_id?: string | null
          opprettet?: string
          orgnr?: string | null
          reko_ring?: string | null
          status?: string
          sted?: string | null
          tags?: string[]
          telefon?: string | null
        }
        Update: {
          bilde_url?: string | null
          bruker_id?: string
          epost?: string | null
          er_seed?: boolean
          grunnlagt?: string | null
          historie?: string | null
          id?: string
          kontaktperson?: string | null
          kvalitetsklasse_tillatelser?: string[]
          lokasjon_geo?: unknown
          matrikkel?: string | null
          mattilsynet_registrert?: boolean
          medlem_siden?: string
          naeringsdrivende_erklaering?: Json | null
          navn?: string
          nedslagsfelt_id?: string | null
          opprettet?: string
          orgnr?: string | null
          reko_ring?: string | null
          status?: string
          sted?: string | null
          tags?: string[]
          telefon?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "produsent_bruker_id_fkey"
            columns: ["bruker_id"]
            isOneToOne: false
            referencedRelation: "bruker"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "produsent_nedslagsfelt_id_fkey"
            columns: ["nedslagsfelt_id"]
            isOneToOne: false
            referencedRelation: "nedslagsfelt"
            referencedColumns: ["id"]
          },
        ]
      }
      reservasjon: {
        Row: {
          id: string
          kurv_id: string
          mengde: number
          opprettet: string
          parti_id: string
          status: string
          utloper_tid: string
        }
        Insert: {
          id?: string
          kurv_id: string
          mengde: number
          opprettet?: string
          parti_id: string
          status?: string
          utloper_tid: string
        }
        Update: {
          id?: string
          kurv_id?: string
          mengde?: number
          opprettet?: string
          parti_id?: string
          status?: string
          utloper_tid?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservasjon_kurv_id_fkey"
            columns: ["kurv_id"]
            isOneToOne: false
            referencedRelation: "kurv"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservasjon_parti_id_fkey"
            columns: ["parti_id"]
            isOneToOne: false
            referencedRelation: "parti"
            referencedColumns: ["id"]
          },
        ]
      }
      rute: {
        Row: {
          breakeven_referanse: string | null
          id: string
          kjol_soner: string[]
          klynge_geo: unknown
          opprettet: string
          sjafor_id: string | null
          status: string
          type: string
          ukesvindu: unknown
        }
        Insert: {
          breakeven_referanse?: string | null
          id?: string
          kjol_soner?: string[]
          klynge_geo?: unknown
          opprettet?: string
          sjafor_id?: string | null
          status?: string
          type: string
          ukesvindu?: unknown
        }
        Update: {
          breakeven_referanse?: string | null
          id?: string
          kjol_soner?: string[]
          klynge_geo?: unknown
          opprettet?: string
          sjafor_id?: string | null
          status?: string
          type?: string
          ukesvindu?: unknown
        }
        Relationships: [
          {
            foreignKeyName: "rute_sjafor_id_fkey"
            columns: ["sjafor_id"]
            isOneToOne: false
            referencedRelation: "bruker"
            referencedColumns: ["id"]
          },
        ]
      }
      salgsbilag: {
        Row: {
          ehf_eksport: Json | null
          er_mal: boolean
          generert_tidspunkt: string
          id: string
          linjer: Json
          ordre_id: string | null
          ordrelinje_id: string | null
          parti_id: string | null
          utsteder: string
        }
        Insert: {
          ehf_eksport?: Json | null
          er_mal?: boolean
          generert_tidspunkt?: string
          id?: string
          linjer?: Json
          ordre_id?: string | null
          ordrelinje_id?: string | null
          parti_id?: string | null
          utsteder: string
        }
        Update: {
          ehf_eksport?: Json | null
          er_mal?: boolean
          generert_tidspunkt?: string
          id?: string
          linjer?: Json
          ordre_id?: string | null
          ordrelinje_id?: string | null
          parti_id?: string | null
          utsteder?: string
        }
        Relationships: [
          {
            foreignKeyName: "salgsbilag_ordre_id_fkey"
            columns: ["ordre_id"]
            isOneToOne: false
            referencedRelation: "ordre"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salgsbilag_ordrelinje_id_fkey"
            columns: ["ordrelinje_id"]
            isOneToOne: false
            referencedRelation: "ordrelinje"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salgsbilag_parti_id_fkey"
            columns: ["parti_id"]
            isOneToOne: false
            referencedRelation: "parti"
            referencedColumns: ["id"]
          },
        ]
      }
      spatial_ref_sys: {
        Row: {
          auth_name: string | null
          auth_srid: number | null
          proj4text: string | null
          srid: number
          srtext: string | null
        }
        Insert: {
          auth_name?: string | null
          auth_srid?: number | null
          proj4text?: string | null
          srid: number
          srtext?: string | null
        }
        Update: {
          auth_name?: string | null
          auth_srid?: number | null
          proj4text?: string | null
          srid?: number
          srtext?: string | null
        }
        Relationships: []
      }
      sporingspost: {
        Row: {
          aktor_id: string | null
          hendelse: string
          id: string
          parti_id: string
          post_hash: string | null
          prev_hash: string | null
          qr_ref: string | null
          sekvens: number
          signatur: string | null
          sted: unknown
          tid_enhet: string | null
          tid_server: string
        }
        Insert: {
          aktor_id?: string | null
          hendelse: string
          id?: string
          parti_id: string
          post_hash?: string | null
          prev_hash?: string | null
          qr_ref?: string | null
          sekvens: number
          signatur?: string | null
          sted?: unknown
          tid_enhet?: string | null
          tid_server?: string
        }
        Update: {
          aktor_id?: string | null
          hendelse?: string
          id?: string
          parti_id?: string
          post_hash?: string | null
          prev_hash?: string | null
          qr_ref?: string | null
          sekvens?: number
          signatur?: string | null
          sted?: unknown
          tid_enhet?: string | null
          tid_server?: string
        }
        Relationships: [
          {
            foreignKeyName: "sporingspost_aktor_id_fkey"
            columns: ["aktor_id"]
            isOneToOne: false
            referencedRelation: "bruker"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sporingspost_parti_id_fkey"
            columns: ["parti_id"]
            isOneToOne: false
            referencedRelation: "parti"
            referencedColumns: ["id"]
          },
        ]
      }
      unntaksko: {
        Row: {
          aktor_id: string | null
          avstemt_av: string | null
          avstemt_tidspunkt: string | null
          grunn: string | null
          id: string
          innkommende_data: Json
          opprettet: string
          ordre_id: string | null
          parti_id: string | null
          rute_id: string | null
          status: string
          type: string
        }
        Insert: {
          aktor_id?: string | null
          avstemt_av?: string | null
          avstemt_tidspunkt?: string | null
          grunn?: string | null
          id?: string
          innkommende_data?: Json
          opprettet?: string
          ordre_id?: string | null
          parti_id?: string | null
          rute_id?: string | null
          status?: string
          type: string
        }
        Update: {
          aktor_id?: string | null
          avstemt_av?: string | null
          avstemt_tidspunkt?: string | null
          grunn?: string | null
          id?: string
          innkommende_data?: Json
          opprettet?: string
          ordre_id?: string | null
          parti_id?: string | null
          rute_id?: string | null
          status?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "unntaksko_aktor_id_fkey"
            columns: ["aktor_id"]
            isOneToOne: false
            referencedRelation: "bruker"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unntaksko_avstemt_av_fkey"
            columns: ["avstemt_av"]
            isOneToOne: false
            referencedRelation: "bruker"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unntaksko_ordre_id_fkey"
            columns: ["ordre_id"]
            isOneToOne: false
            referencedRelation: "ordre"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unntaksko_parti_id_fkey"
            columns: ["parti_id"]
            isOneToOne: false
            referencedRelation: "parti"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "unntaksko_rute_id_fkey"
            columns: ["rute_id"]
            isOneToOne: false
            referencedRelation: "rute"
            referencedColumns: ["id"]
          },
        ]
      }
      verifikasjonsmetadata: {
        Row: {
          eier_id: string
          eier_type: string
          ekstern_id: string | null
          id: string
          kilde_url: string | null
          opprettet: string
          ordning: string
          status: string
          verifisert_dato: string | null
        }
        Insert: {
          eier_id: string
          eier_type: string
          ekstern_id?: string | null
          id?: string
          kilde_url?: string | null
          opprettet?: string
          ordning: string
          status?: string
          verifisert_dato?: string | null
        }
        Update: {
          eier_id?: string
          eier_type?: string
          ekstern_id?: string | null
          id?: string
          kilde_url?: string | null
          opprettet?: string
          ordning?: string
          status?: string
          verifisert_dato?: string | null
        }
        Relationships: []
      }
      voucher: {
        Row: {
          binding: string | null
          husholdning_ref: string | null
          id: string
          opprettet: string
          status: string
          stiftelse_id: string | null
          verdi: number
        }
        Insert: {
          binding?: string | null
          husholdning_ref?: string | null
          id?: string
          opprettet?: string
          status?: string
          stiftelse_id?: string | null
          verdi?: number
        }
        Update: {
          binding?: string | null
          husholdning_ref?: string | null
          id?: string
          opprettet?: string
          status?: string
          stiftelse_id?: string | null
          verdi?: number
        }
        Relationships: []
      }
    }
    Views: {
      geography_columns: {
        Row: {
          coord_dimension: number | null
          f_geography_column: unknown
          f_table_catalog: unknown
          f_table_name: unknown
          f_table_schema: unknown
          srid: number | null
          type: string | null
        }
        Relationships: []
      }
      geometry_columns: {
        Row: {
          coord_dimension: number | null
          f_geometry_column: unknown
          f_table_catalog: string | null
          f_table_name: unknown
          f_table_schema: unknown
          srid: number | null
          type: string | null
        }
        Insert: {
          coord_dimension?: number | null
          f_geometry_column?: unknown
          f_table_catalog?: string | null
          f_table_name?: unknown
          f_table_schema?: unknown
          srid?: number | null
          type?: string | null
        }
        Update: {
          coord_dimension?: number | null
          f_geometry_column?: unknown
          f_table_catalog?: string | null
          f_table_name?: unknown
          f_table_schema?: unknown
          srid?: number | null
          type?: string | null
        }
        Relationships: []
      }
      produsent_katalog: {
        Row: {
          bilde_url: string | null
          er_seed: boolean | null
          grunnlagt: string | null
          historie: string | null
          id: string | null
          lokasjon_geo: unknown
          medlem_siden: string | null
          naeringsdrivende: boolean | null
          navn: string | null
          nedslagsfelt_id: string | null
          region: string | null
          status: string | null
          sted: string | null
          tags: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: "produsent_nedslagsfelt_id_fkey"
            columns: ["nedslagsfelt_id"]
            isOneToOne: false
            referencedRelation: "nedslagsfelt"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      _postgis_deprecate: {
        Args: { newname: string; oldname: string; version: string }
        Returns: undefined
      }
      _postgis_index_extent: {
        Args: { col: string; tbl: unknown }
        Returns: unknown
      }
      _postgis_pgsql_version: { Args: never; Returns: string }
      _postgis_scripts_pgsql_version: { Args: never; Returns: string }
      _postgis_selectivity: {
        Args: { att_name: string; geom: unknown; mode?: string; tbl: unknown }
        Returns: number
      }
      _postgis_stats: {
        Args: { ""?: string; att_name: string; tbl: unknown }
        Returns: string
      }
      _st_3dintersects: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_contains: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_containsproperly: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_coveredby:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      _st_covers:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      _st_crosses: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_dwithin: {
        Args: {
          geog1: unknown
          geog2: unknown
          tolerance: number
          use_spheroid?: boolean
        }
        Returns: boolean
      }
      _st_equals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      _st_intersects: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_linecrossingdirection: {
        Args: { line1: unknown; line2: unknown }
        Returns: number
      }
      _st_longestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      _st_maxdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      _st_orderingequals: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_overlaps: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_sortablehash: { Args: { geom: unknown }; Returns: number }
      _st_touches: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      _st_voronoi: {
        Args: {
          clip?: unknown
          g1: unknown
          return_polygons?: boolean
          tolerance?: number
        }
        Returns: unknown
      }
      _st_within: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      addauth: { Args: { "": string }; Returns: boolean }
      addgeometrycolumn:
        | {
            Args: {
              catalog_name: string
              column_name: string
              new_dim: number
              new_srid_in: number
              new_type: string
              schema_name: string
              table_name: string
              use_typmod?: boolean
            }
            Returns: string
          }
        | {
            Args: {
              column_name: string
              new_dim: number
              new_srid: number
              new_type: string
              schema_name: string
              table_name: string
              use_typmod?: boolean
            }
            Returns: string
          }
        | {
            Args: {
              column_name: string
              new_dim: number
              new_srid: number
              new_type: string
              table_name: string
              use_typmod?: boolean
            }
            Returns: string
          }
      angrerett_status_for_produkt: {
        Args: { p_juridisk_status: Json; p_kategori: string }
        Returns: string
      }
      anonymiser_sporingspost_aktor: {
        Args: { p_bruker_id: string }
        Returns: Json
      }
      disablelongtransactions: { Args: never; Returns: string }
      dropgeometrycolumn:
        | {
            Args: {
              catalog_name: string
              column_name: string
              schema_name: string
              table_name: string
            }
            Returns: string
          }
        | {
            Args: {
              column_name: string
              schema_name: string
              table_name: string
            }
            Returns: string
          }
        | { Args: { column_name: string; table_name: string }; Returns: string }
      dropgeometrytable:
        | {
            Args: {
              catalog_name: string
              schema_name: string
              table_name: string
            }
            Returns: string
          }
        | { Args: { schema_name: string; table_name: string }; Returns: string }
        | { Args: { table_name: string }; Returns: string }
      enablelongtransactions: { Args: never; Returns: string }
      equals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      er_admin: { Args: never; Returns: boolean }
      er_verifisert_kjoper: {
        Args: { p_bruker_id: string; p_parti_id: string; p_produkt_id: string }
        Returns: boolean
      }
      fjern_fra_kurv: {
        Args: { p_kurv_id: string; p_parti_id: string }
        Returns: Json
      }
      frigjor_utlopte_reservasjoner: { Args: never; Returns: number }
      geometry: { Args: { "": string }; Returns: unknown }
      geometry_above: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_below: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_cmp: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      geometry_contained_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_contains: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_contains_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_distance_box: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      geometry_distance_centroid: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      geometry_eq: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_ge: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_gt: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_le: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_left: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_lt: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overabove: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overbelow: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overlaps: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overlaps_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overleft: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_overright: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_right: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_same: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_same_3d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geometry_within: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      geomfromewkt: { Args: { "": string }; Returns: unknown }
      gettransactionid: { Args: never; Returns: unknown }
      gjeldende_bruker_id: { Args: never; Returns: string }
      gjeldende_produsent_ids: { Args: never; Returns: string[] }
      legg_i_kurv: {
        Args: { p_mengde: number; p_parti_id: string }
        Returns: Json
      }
      longtransactionsenabled: { Args: never; Returns: boolean }
      min_plukkrute: {
        Args: never
        Returns: {
          ordre_id: string
          parti_id: string
          rute_id: string
          status: string
        }[]
      }
      mine_kurv_ids: { Args: never; Returns: string[] }
      mine_ordre_ids_som_forbruker: { Args: never; Returns: string[] }
      mine_ordre_ids_via_ordrelinje: { Args: never; Returns: string[] }
      mine_ordrelinje_ids_som_forbruker: { Args: never; Returns: string[] }
      mine_ordrelinje_ids_som_produsent: { Args: never; Returns: string[] }
      mine_ordrelinje_produkter: {
        Args: { p_ordre_id: string }
        Returns: {
          enhet: string
          ordrelinje_id: string
          produkt_navn: string
        }[]
      }
      mine_voucher_ids: { Args: never; Returns: string[] }
      nyhetsbrev_meld_pa: {
        Args: { p_epost: string; p_samtykke_tekst: string }
        Returns: undefined
      }
      oppdater_kurv_mengde: {
        Args: { p_kurv_id: string; p_ny_mengde: number; p_parti_id: string }
        Returns: Json
      }
      ordre_betalt_hendelse_b: {
        Args: {
          p_avrund_oppover?: boolean
          p_kurv_id: string
          p_leveringsgebyr?: number
          p_provisjonsats?: number
          p_vipps_ref: string
        }
        Returns: Json
      }
      pakk_signer_hendelse_a: {
        Args: {
          p_holdbarhet: string
          p_kvalitetsklasse: string
          p_mengde_tilgjengelig: number
          p_mva_sats?: number
          p_pris_grunnlag: number
          p_produkt_id: string
          p_selger_av_rekord: string
          p_signatur?: string
          p_temp_sone: string
          p_test_indusert_feil?: string
        }
        Returns: Json
      }
      pakk_signer_hendelse_a_v2: {
        Args: {
          p_holdbarhet: string
          p_kvalitetsklasse: string
          p_mengde_tilgjengelig: number
          p_pris_grunnlag: number
          p_produkt_id: string
          p_rescue_story?: string
          p_selger_av_rekord: string
          p_signatur?: string
          p_temp_sone: string
        }
        Returns: Json
      }
      populate_geometry_columns:
        | { Args: { tbl_oid: unknown; use_typmod?: boolean }; Returns: number }
        | { Args: { use_typmod?: boolean }; Returns: string }
      postgis_constraint_dims: {
        Args: { geomcolumn: string; geomschema: string; geomtable: string }
        Returns: number
      }
      postgis_constraint_srid: {
        Args: { geomcolumn: string; geomschema: string; geomtable: string }
        Returns: number
      }
      postgis_constraint_type: {
        Args: { geomcolumn: string; geomschema: string; geomtable: string }
        Returns: string
      }
      postgis_extensions_upgrade: { Args: never; Returns: string }
      postgis_full_version: { Args: never; Returns: string }
      postgis_geos_version: { Args: never; Returns: string }
      postgis_lib_build_date: { Args: never; Returns: string }
      postgis_lib_revision: { Args: never; Returns: string }
      postgis_lib_version: { Args: never; Returns: string }
      postgis_libjson_version: { Args: never; Returns: string }
      postgis_liblwgeom_version: { Args: never; Returns: string }
      postgis_libprotobuf_version: { Args: never; Returns: string }
      postgis_libxml_version: { Args: never; Returns: string }
      postgis_proj_version: { Args: never; Returns: string }
      postgis_scripts_build_date: { Args: never; Returns: string }
      postgis_scripts_installed: { Args: never; Returns: string }
      postgis_scripts_released: { Args: never; Returns: string }
      postgis_svn_version: { Args: never; Returns: string }
      postgis_type_name: {
        Args: {
          coord_dimension: number
          geomname: string
          use_new_name?: boolean
        }
        Returns: string
      }
      postgis_version: { Args: never; Returns: string }
      postgis_wagyu_version: { Args: never; Returns: string }
      reserver_for_kurv: {
        Args: {
          p_kurv_id: string
          p_mengde: number
          p_parti_id: string
          p_ttl_sekunder?: number
        }
        Returns: Json
      }
      sett_min_rolle: { Args: { ny_rolle: string }; Returns: undefined }
      sjafor_bekreft_levering: {
        Args: {
          p_bekreftelse?: string
          p_ordre_id: string
          p_parti_id: string
          p_signatur?: string
          p_tid_enhet?: string
        }
        Returns: Json
      }
      st_3dclosestpoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_3ddistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_3dintersects: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_3dlongestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_3dmakebox: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_3dmaxdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_3dshortestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_addpoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_angle:
        | { Args: { line1: unknown; line2: unknown }; Returns: number }
        | {
            Args: { pt1: unknown; pt2: unknown; pt3: unknown; pt4?: unknown }
            Returns: number
          }
      st_area:
        | { Args: { geog: unknown; use_spheroid?: boolean }; Returns: number }
        | { Args: { "": string }; Returns: number }
      st_asencodedpolyline: {
        Args: { geom: unknown; nprecision?: number }
        Returns: string
      }
      st_asewkt: { Args: { "": string }; Returns: string }
      st_asgeojson:
        | {
            Args: { geog: unknown; maxdecimaldigits?: number; options?: number }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; options?: number }
            Returns: string
          }
        | {
            Args: {
              geom_column?: string
              maxdecimaldigits?: number
              pretty_bool?: boolean
              r: Record<string, unknown>
            }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
      st_asgml:
        | {
            Args: {
              geog: unknown
              id?: string
              maxdecimaldigits?: number
              nprefix?: string
              options?: number
            }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; options?: number }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
        | {
            Args: {
              geog: unknown
              id?: string
              maxdecimaldigits?: number
              nprefix?: string
              options?: number
              version: number
            }
            Returns: string
          }
        | {
            Args: {
              geom: unknown
              id?: string
              maxdecimaldigits?: number
              nprefix?: string
              options?: number
              version: number
            }
            Returns: string
          }
      st_askml:
        | {
            Args: { geog: unknown; maxdecimaldigits?: number; nprefix?: string }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; nprefix?: string }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
      st_aslatlontext: {
        Args: { geom: unknown; tmpl?: string }
        Returns: string
      }
      st_asmarc21: { Args: { format?: string; geom: unknown }; Returns: string }
      st_asmvtgeom: {
        Args: {
          bounds: unknown
          buffer?: number
          clip_geom?: boolean
          extent?: number
          geom: unknown
        }
        Returns: unknown
      }
      st_assvg:
        | {
            Args: { geog: unknown; maxdecimaldigits?: number; rel?: number }
            Returns: string
          }
        | {
            Args: { geom: unknown; maxdecimaldigits?: number; rel?: number }
            Returns: string
          }
        | { Args: { "": string }; Returns: string }
      st_astext: { Args: { "": string }; Returns: string }
      st_astwkb:
        | {
            Args: {
              geom: unknown
              prec?: number
              prec_m?: number
              prec_z?: number
              with_boxes?: boolean
              with_sizes?: boolean
            }
            Returns: string
          }
        | {
            Args: {
              geom: unknown[]
              ids: number[]
              prec?: number
              prec_m?: number
              prec_z?: number
              with_boxes?: boolean
              with_sizes?: boolean
            }
            Returns: string
          }
      st_asx3d: {
        Args: { geom: unknown; maxdecimaldigits?: number; options?: number }
        Returns: string
      }
      st_azimuth:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: number }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: number }
      st_boundingdiagonal: {
        Args: { fits?: boolean; geom: unknown }
        Returns: unknown
      }
      st_buffer:
        | {
            Args: { geom: unknown; options?: string; radius: number }
            Returns: unknown
          }
        | {
            Args: { geom: unknown; quadsegs: number; radius: number }
            Returns: unknown
          }
      st_centroid: { Args: { "": string }; Returns: unknown }
      st_clipbybox2d: {
        Args: { box: unknown; geom: unknown }
        Returns: unknown
      }
      st_closestpoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_collect: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown }
      st_concavehull: {
        Args: {
          param_allow_holes?: boolean
          param_geom: unknown
          param_pctconvex: number
        }
        Returns: unknown
      }
      st_contains: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_containsproperly: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_coorddim: { Args: { geometry: unknown }; Returns: number }
      st_coveredby:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_covers:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_crosses: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_curvetoline: {
        Args: { flags?: number; geom: unknown; tol?: number; toltype?: number }
        Returns: unknown
      }
      st_delaunaytriangles: {
        Args: { flags?: number; g1: unknown; tolerance?: number }
        Returns: unknown
      }
      st_difference: {
        Args: { geom1: unknown; geom2: unknown; gridsize?: number }
        Returns: unknown
      }
      st_disjoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_distance:
        | {
            Args: { geog1: unknown; geog2: unknown; use_spheroid?: boolean }
            Returns: number
          }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: number }
      st_distancesphere:
        | { Args: { geom1: unknown; geom2: unknown }; Returns: number }
        | {
            Args: { geom1: unknown; geom2: unknown; radius: number }
            Returns: number
          }
      st_distancespheroid: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_dwithin: {
        Args: {
          geog1: unknown
          geog2: unknown
          tolerance: number
          use_spheroid?: boolean
        }
        Returns: boolean
      }
      st_equals: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_expand:
        | { Args: { box: unknown; dx: number; dy: number }; Returns: unknown }
        | {
            Args: { box: unknown; dx: number; dy: number; dz?: number }
            Returns: unknown
          }
        | {
            Args: {
              dm?: number
              dx: number
              dy: number
              dz?: number
              geom: unknown
            }
            Returns: unknown
          }
      st_force3d: { Args: { geom: unknown; zvalue?: number }; Returns: unknown }
      st_force3dm: {
        Args: { geom: unknown; mvalue?: number }
        Returns: unknown
      }
      st_force3dz: {
        Args: { geom: unknown; zvalue?: number }
        Returns: unknown
      }
      st_force4d: {
        Args: { geom: unknown; mvalue?: number; zvalue?: number }
        Returns: unknown
      }
      st_generatepoints:
        | { Args: { area: unknown; npoints: number }; Returns: unknown }
        | {
            Args: { area: unknown; npoints: number; seed: number }
            Returns: unknown
          }
      st_geogfromtext: { Args: { "": string }; Returns: unknown }
      st_geographyfromtext: { Args: { "": string }; Returns: unknown }
      st_geohash:
        | { Args: { geog: unknown; maxchars?: number }; Returns: string }
        | { Args: { geom: unknown; maxchars?: number }; Returns: string }
      st_geomcollfromtext: { Args: { "": string }; Returns: unknown }
      st_geometricmedian: {
        Args: {
          fail_if_not_converged?: boolean
          g: unknown
          max_iter?: number
          tolerance?: number
        }
        Returns: unknown
      }
      st_geometryfromtext: { Args: { "": string }; Returns: unknown }
      st_geomfromewkt: { Args: { "": string }; Returns: unknown }
      st_geomfromgeojson:
        | { Args: { "": Json }; Returns: unknown }
        | { Args: { "": Json }; Returns: unknown }
        | { Args: { "": string }; Returns: unknown }
      st_geomfromgml: { Args: { "": string }; Returns: unknown }
      st_geomfromkml: { Args: { "": string }; Returns: unknown }
      st_geomfrommarc21: { Args: { marc21xml: string }; Returns: unknown }
      st_geomfromtext: { Args: { "": string }; Returns: unknown }
      st_gmltosql: { Args: { "": string }; Returns: unknown }
      st_hasarc: { Args: { geometry: unknown }; Returns: boolean }
      st_hausdorffdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_hexagon: {
        Args: { cell_i: number; cell_j: number; origin?: unknown; size: number }
        Returns: unknown
      }
      st_hexagongrid: {
        Args: { bounds: unknown; size: number }
        Returns: Record<string, unknown>[]
      }
      st_interpolatepoint: {
        Args: { line: unknown; point: unknown }
        Returns: number
      }
      st_intersection: {
        Args: { geom1: unknown; geom2: unknown; gridsize?: number }
        Returns: unknown
      }
      st_intersects:
        | { Args: { geog1: unknown; geog2: unknown }; Returns: boolean }
        | { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_isvaliddetail: {
        Args: { flags?: number; geom: unknown }
        Returns: Database["public"]["CompositeTypes"]["valid_detail"]
        SetofOptions: {
          from: "*"
          to: "valid_detail"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      st_length:
        | { Args: { geog: unknown; use_spheroid?: boolean }; Returns: number }
        | { Args: { "": string }; Returns: number }
      st_letters: { Args: { font?: Json; letters: string }; Returns: unknown }
      st_linecrossingdirection: {
        Args: { line1: unknown; line2: unknown }
        Returns: number
      }
      st_linefromencodedpolyline: {
        Args: { nprecision?: number; txtin: string }
        Returns: unknown
      }
      st_linefromtext: { Args: { "": string }; Returns: unknown }
      st_linelocatepoint: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_linetocurve: { Args: { geometry: unknown }; Returns: unknown }
      st_locatealong: {
        Args: { geometry: unknown; leftrightoffset?: number; measure: number }
        Returns: unknown
      }
      st_locatebetween: {
        Args: {
          frommeasure: number
          geometry: unknown
          leftrightoffset?: number
          tomeasure: number
        }
        Returns: unknown
      }
      st_locatebetweenelevations: {
        Args: { fromelevation: number; geometry: unknown; toelevation: number }
        Returns: unknown
      }
      st_longestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_makebox2d: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_makeline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_makevalid: {
        Args: { geom: unknown; params: string }
        Returns: unknown
      }
      st_maxdistance: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: number
      }
      st_minimumboundingcircle: {
        Args: { inputgeom: unknown; segs_per_quarter?: number }
        Returns: unknown
      }
      st_mlinefromtext: { Args: { "": string }; Returns: unknown }
      st_mpointfromtext: { Args: { "": string }; Returns: unknown }
      st_mpolyfromtext: { Args: { "": string }; Returns: unknown }
      st_multilinestringfromtext: { Args: { "": string }; Returns: unknown }
      st_multipointfromtext: { Args: { "": string }; Returns: unknown }
      st_multipolygonfromtext: { Args: { "": string }; Returns: unknown }
      st_node: { Args: { g: unknown }; Returns: unknown }
      st_normalize: { Args: { geom: unknown }; Returns: unknown }
      st_offsetcurve: {
        Args: { distance: number; line: unknown; params?: string }
        Returns: unknown
      }
      st_orderingequals: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_overlaps: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: boolean
      }
      st_perimeter: {
        Args: { geog: unknown; use_spheroid?: boolean }
        Returns: number
      }
      st_pointfromtext: { Args: { "": string }; Returns: unknown }
      st_pointm: {
        Args: {
          mcoordinate: number
          srid?: number
          xcoordinate: number
          ycoordinate: number
        }
        Returns: unknown
      }
      st_pointz: {
        Args: {
          srid?: number
          xcoordinate: number
          ycoordinate: number
          zcoordinate: number
        }
        Returns: unknown
      }
      st_pointzm: {
        Args: {
          mcoordinate: number
          srid?: number
          xcoordinate: number
          ycoordinate: number
          zcoordinate: number
        }
        Returns: unknown
      }
      st_polyfromtext: { Args: { "": string }; Returns: unknown }
      st_polygonfromtext: { Args: { "": string }; Returns: unknown }
      st_project: {
        Args: { azimuth: number; distance: number; geog: unknown }
        Returns: unknown
      }
      st_quantizecoordinates: {
        Args: {
          g: unknown
          prec_m?: number
          prec_x: number
          prec_y?: number
          prec_z?: number
        }
        Returns: unknown
      }
      st_reduceprecision: {
        Args: { geom: unknown; gridsize: number }
        Returns: unknown
      }
      st_relate: { Args: { geom1: unknown; geom2: unknown }; Returns: string }
      st_removerepeatedpoints: {
        Args: { geom: unknown; tolerance?: number }
        Returns: unknown
      }
      st_segmentize: {
        Args: { geog: unknown; max_segment_length: number }
        Returns: unknown
      }
      st_setsrid:
        | { Args: { geog: unknown; srid: number }; Returns: unknown }
        | { Args: { geom: unknown; srid: number }; Returns: unknown }
      st_sharedpaths: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_shortestline: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_simplifypolygonhull: {
        Args: { geom: unknown; is_outer?: boolean; vertex_fraction: number }
        Returns: unknown
      }
      st_split: { Args: { geom1: unknown; geom2: unknown }; Returns: unknown }
      st_square: {
        Args: { cell_i: number; cell_j: number; origin?: unknown; size: number }
        Returns: unknown
      }
      st_squaregrid: {
        Args: { bounds: unknown; size: number }
        Returns: Record<string, unknown>[]
      }
      st_srid:
        | { Args: { geog: unknown }; Returns: number }
        | { Args: { geom: unknown }; Returns: number }
      st_subdivide: {
        Args: { geom: unknown; gridsize?: number; maxvertices?: number }
        Returns: unknown[]
      }
      st_swapordinates: {
        Args: { geom: unknown; ords: unknown }
        Returns: unknown
      }
      st_symdifference: {
        Args: { geom1: unknown; geom2: unknown; gridsize?: number }
        Returns: unknown
      }
      st_symmetricdifference: {
        Args: { geom1: unknown; geom2: unknown }
        Returns: unknown
      }
      st_tileenvelope: {
        Args: {
          bounds?: unknown
          margin?: number
          x: number
          y: number
          zoom: number
        }
        Returns: unknown
      }
      st_touches: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_transform:
        | {
            Args: { from_proj: string; geom: unknown; to_proj: string }
            Returns: unknown
          }
        | {
            Args: { from_proj: string; geom: unknown; to_srid: number }
            Returns: unknown
          }
        | { Args: { geom: unknown; to_proj: string }; Returns: unknown }
      st_triangulatepolygon: { Args: { g1: unknown }; Returns: unknown }
      st_union:
        | { Args: { geom1: unknown; geom2: unknown }; Returns: unknown }
        | {
            Args: { geom1: unknown; geom2: unknown; gridsize: number }
            Returns: unknown
          }
      st_voronoilines: {
        Args: { extend_to?: unknown; g1: unknown; tolerance?: number }
        Returns: unknown
      }
      st_voronoipolygons: {
        Args: { extend_to?: unknown; g1: unknown; tolerance?: number }
        Returns: unknown
      }
      st_within: { Args: { geom1: unknown; geom2: unknown }; Returns: boolean }
      st_wkbtosql: { Args: { wkb: string }; Returns: unknown }
      st_wkttosql: { Args: { "": string }; Returns: unknown }
      st_wrapx: {
        Args: { geom: unknown; move: number; wrap: number }
        Returns: unknown
      }
      unlockrows: { Args: { "": string }; Returns: number }
      updategeometrysrid: {
        Args: {
          catalogn_name: string
          column_name: string
          new_srid_in: number
          schema_name: string
          table_name: string
        }
        Returns: string
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      geometry_dump: {
        path: number[] | null
        geom: unknown
      }
      valid_detail: {
        valid: boolean | null
        reason: string | null
        location: unknown
      }
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const

