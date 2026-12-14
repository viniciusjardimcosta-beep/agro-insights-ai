export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      ai_messages: {
        Row: {
          content: string
          created_at: string
          id: string
          role: string
          thread_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          role: string
          thread_id: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          role?: string
          thread_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "ai_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_threads: {
        Row: {
          created_at: string
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      audit_events: {
        Row: {
          correlation_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string | null
          event_type: string
          id: string
          metadata: NonNullable<Json>
          property_id: string | null
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          correlation_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          event_type: string
          id?: string
          metadata?: NonNullable<Json>
          property_id?: string | null
          status?: string
          user_id?: string | null
        }
        Update: {
          correlation_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          event_type?: string
          id?: string
          metadata?: NonNullable<Json>
          property_id?: string | null
          status?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_events_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_checkouts: {
        Row: {
          checkout_url: string | null
          created_at: string
          expires_at: string
          id: string
          mode: string
          plan_code: string
          provider: string
          provider_checkout_id: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          checkout_url?: string | null
          created_at?: string
          expires_at: string
          id?: string
          mode?: string
          plan_code: string
          provider: string
          provider_checkout_id?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          checkout_url?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          mode?: string
          plan_code?: string
          provider?: string
          provider_checkout_id?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      billing_eligibility: {
        Row: {
          consumed_at: string | null
          created_at: string
          founder_eligible: boolean
          granted_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          consumed_at?: string | null
          created_at?: string
          founder_eligible?: boolean
          granted_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          consumed_at?: string | null
          created_at?: string
          founder_eligible?: boolean
          granted_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      billing_events: {
        Row: {
          created_at: string
          error_code: string | null
          event_type: string
          id: string
          processed_at: string | null
          provider: string
          provider_event_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_code?: string | null
          event_type: string
          id?: string
          processed_at?: string | null
          provider: string
          provider_event_id: string
          status?: string
        }
        Update: {
          created_at?: string
          error_code?: string | null
          event_type?: string
          id?: string
          processed_at?: string | null
          provider?: string
          provider_event_id?: string
          status?: string
        }
        Relationships: []
      }
      cattle_costs: {
        Row: {
          amount: number
          category: string
          created_at: string
          created_by: string | null
          date: string
          description: string | null
          id: string
          lot_id: string | null
          notes: string | null
          property_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          category: string
          created_at?: string
          created_by?: string | null
          date: string
          description?: string | null
          id?: string
          lot_id?: string | null
          notes?: string | null
          property_id?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          created_by?: string | null
          date?: string
          description?: string | null
          id?: string
          lot_id?: string | null
          notes?: string | null
          property_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cattle_costs_lot_id_fkey"
            columns: ["lot_id"]
            isOneToOne: false
            referencedRelation: "cattle_lots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cattle_costs_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      cattle_losses: {
        Row: {
          cause: string | null
          created_at: string
          created_by: string | null
          date: string
          head_count: number
          id: string
          lot_id: string
          notes: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cause?: string | null
          created_at?: string
          created_by?: string | null
          date: string
          head_count: number
          id?: string
          lot_id: string
          notes?: string | null
          user_id: string
        }
        Update: {
          cause?: string | null
          created_at?: string
          created_by?: string | null
          date?: string
          head_count?: number
          id?: string
          lot_id?: string
          notes?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cattle_losses_lot_id_fkey"
            columns: ["lot_id"]
            isOneToOne: false
            referencedRelation: "cattle_lots"
            referencedColumns: ["id"]
          },
        ]
      }
      cattle_lot_photos: {
        Row: {
          created_at: string
          id: string
          lot_id: string
          path: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          lot_id: string
          path: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          lot_id?: string
          path?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cattle_lot_photos_lot_id_fkey"
            columns: ["lot_id"]
            isOneToOne: false
            referencedRelation: "cattle_lots"
            referencedColumns: ["id"]
          },
        ]
      }
      cattle_lots: {
        Row: {
          born_here: boolean
          created_at: string
          dam_lot_id: string | null
          entry_age_months: number | null
          entry_avg_weight_kg: number | null
          entry_date: string
          field_id: string | null
          head_count: number
          id: string
          name: string
          notes: string | null
          phase: string
          property_id: string | null
          purchase_amount: number
          sex: string | null
          sire_name: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          born_here?: boolean
          created_at?: string
          dam_lot_id?: string | null
          entry_age_months?: number | null
          entry_avg_weight_kg?: number | null
          entry_date: string
          field_id?: string | null
          head_count: number
          id?: string
          name: string
          notes?: string | null
          phase?: string
          property_id?: string | null
          purchase_amount?: number
          sex?: string | null
          sire_name?: string | null
          status?: string
          user_id: string
        }
        Update: {
          born_here?: boolean
          created_at?: string
          dam_lot_id?: string | null
          entry_age_months?: number | null
          entry_avg_weight_kg?: number | null
          entry_date?: string
          field_id?: string | null
          head_count?: number
          id?: string
          name?: string
          notes?: string | null
          phase?: string
          property_id?: string | null
          purchase_amount?: number
          sex?: string | null
          sire_name?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cattle_lots_dam_lot_id_fkey"
            columns: ["dam_lot_id"]
            isOneToOne: false
            referencedRelation: "cattle_lots"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cattle_lots_field_id_fkey"
            columns: ["field_id"]
            isOneToOne: false
            referencedRelation: "fields"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cattle_lots_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      cattle_sales: {
        Row: {
          amount: number
          arrobas: number | null
          created_at: string
          created_by: string | null
          date: string
          head_count: number
          id: string
          lot_id: string
          notes: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          arrobas?: number | null
          created_at?: string
          created_by?: string | null
          date: string
          head_count: number
          id?: string
          lot_id: string
          notes?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          arrobas?: number | null
          created_at?: string
          created_by?: string | null
          date?: string
          head_count?: number
          id?: string
          lot_id?: string
          notes?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cattle_sales_lot_id_fkey"
            columns: ["lot_id"]
            isOneToOne: false
            referencedRelation: "cattle_lots"
            referencedColumns: ["id"]
          },
        ]
      }
      cattle_weighings: {
        Row: {
          avg_weight_kg: number
          created_at: string
          date: string
          id: string
          lot_id: string
          notes: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          avg_weight_kg: number
          created_at?: string
          date: string
          id?: string
          lot_id: string
          notes?: string | null
          user_id: string
        }
        Update: {
          avg_weight_kg?: number
          created_at?: string
          date?: string
          id?: string
          lot_id?: string
          notes?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cattle_weighings_lot_id_fkey"
            columns: ["lot_id"]
            isOneToOne: false
            referencedRelation: "cattle_lots"
            referencedColumns: ["id"]
          },
        ]
      }
      costs: {
        Row: {
          amount: number
          category: string
          created_at: string
          created_by: string | null
          date: string
          description: string | null
          field_id: string
          id: string
          notes: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          category: string
          created_at?: string
          created_by?: string | null
          date?: string
          description?: string | null
          field_id: string
          id?: string
          notes?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          created_by?: string | null
          date?: string
          description?: string | null
          field_id?: string
          id?: string
          notes?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "costs_field_id_fkey"
            columns: ["field_id"]
            isOneToOne: false
            referencedRelation: "fields"
            referencedColumns: ["id"]
          },
        ]
      }
      crop_sales: {
        Row: {
          amount: number
          bags: number
          buyer: string | null
          created_at: string
          created_by: string | null
          date: string
          field_id: string
          id: string
          notes: string | null
          price_per_bag: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          bags: number
          buyer?: string | null
          created_at?: string
          created_by?: string | null
          date?: string
          field_id: string
          id?: string
          notes?: string | null
          price_per_bag: number
          user_id: string
        }
        Update: {
          amount?: number
          bags?: number
          buyer?: string | null
          created_at?: string
          created_by?: string | null
          date?: string
          field_id?: string
          id?: string
          notes?: string | null
          price_per_bag?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "crop_sales_field_id_fkey"
            columns: ["field_id"]
            isOneToOne: false
            referencedRelation: "fields"
            referencedColumns: ["id"]
          },
        ]
      }
      diagnostics: {
        Row: {
          created_at: string
          health_score: number
          id: string
          report: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          health_score?: number
          id?: string
          report?: NonNullable<Json>
          user_id: string
        }
        Update: {
          created_at?: string
          health_score?: number
          id?: string
          report?: NonNullable<Json>
          user_id?: string
        }
        Relationships: []
      }
      feedback_responses: {
        Row: {
          answers: NonNullable<Json>
          bonus_granted: boolean
          created_at: string
          id: string
          nps: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          answers: NonNullable<Json>
          bonus_granted?: boolean
          created_at?: string
          id?: string
          nps?: number | null
          user_id: string
        }
        Update: {
          answers?: NonNullable<Json>
          bonus_granted?: boolean
          created_at?: string
          id?: string
          nps?: number | null
          user_id?: string
        }
        Relationships: []
      }
      fields: {
        Row: {
          area: number
          created_at: string
          crop: string
          estimated_yield: number | null
          id: string
          name: string
          planting_date: string | null
          property_id: string
          real_yield: number | null
          season: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          area?: number
          created_at?: string
          crop: string
          estimated_yield?: number | null
          id?: string
          name: string
          planting_date?: string | null
          property_id: string
          real_yield?: number | null
          season?: string | null
          user_id: string
        }
        Update: {
          area?: number
          created_at?: string
          crop?: string
          estimated_yield?: number | null
          id?: string
          name?: string
          planting_date?: string | null
          property_id?: string
          real_yield?: number | null
          season?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fields_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      intelligence_alerts: {
        Row: {
          action_label: string | null
          action_route: string | null
          alert_key: string
          created_at: string
          first_seen_at: string
          id: string
          impact: string | null
          last_seen_at: string
          message: string
          metric_name: string | null
          metric_value: string | null
          previous_value: string | null
          property_id: string | null
          resolved_at: string | null
          severity: string
          status: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action_label?: string | null
          action_route?: string | null
          alert_key: string
          created_at?: string
          first_seen_at?: string
          id?: string
          impact?: string | null
          last_seen_at?: string
          message?: string
          metric_name?: string | null
          metric_value?: string | null
          previous_value?: string | null
          property_id?: string | null
          resolved_at?: string | null
          severity: string
          status?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          action_label?: string | null
          action_route?: string | null
          alert_key?: string
          created_at?: string
          first_seen_at?: string
          id?: string
          impact?: string | null
          last_seen_at?: string
          message?: string
          metric_name?: string | null
          metric_value?: string | null
          previous_value?: string | null
          property_id?: string | null
          resolved_at?: string | null
          severity?: string
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "intelligence_alerts_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      prices: {
        Row: {
          created_at: string
          crop: string
          date: string
          id: string
          price_per_bag: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          crop: string
          date?: string
          id?: string
          price_per_bag?: number
          user_id: string
        }
        Update: {
          created_at?: string
          crop?: string
          date?: string
          id?: string
          price_per_bag?: number
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          activities: string[]
          created_at: string
          email: string | null
          id: string
          name: string | null
          privacy_accepted_at: string | null
          privacy_version: string | null
          terms_accepted_at: string | null
          terms_version: string | null
        }
        ComputedFields: never
        Insert: {
          activities?: string[]
          created_at?: string
          email?: string | null
          id: string
          name?: string | null
          privacy_accepted_at?: string | null
          privacy_version?: string | null
          terms_accepted_at?: string | null
          terms_version?: string | null
        }
        Update: {
          activities?: string[]
          created_at?: string
          email?: string | null
          id?: string
          name?: string | null
          privacy_accepted_at?: string | null
          privacy_version?: string | null
          terms_accepted_at?: string | null
          terms_version?: string | null
        }
        Relationships: []
      }
      properties: {
        Row: {
          activity: string | null
          city: string | null
          created_at: string
          id: string
          name: string
          state: string | null
          total_area: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activity?: string | null
          city?: string | null
          created_at?: string
          id?: string
          name: string
          state?: string | null
          total_area?: number
          user_id: string
        }
        Update: {
          activity?: string | null
          city?: string | null
          created_at?: string
          id?: string
          name?: string
          state?: string | null
          total_area?: number
          user_id?: string
        }
        Relationships: []
      }
      referral_codes: {
        Row: {
          code: string
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          user_id: string
        }
        Update: {
          code?: string
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      referrals: {
        Row: {
          created_at: string
          credit_cents: number | null
          id: string
          qualified_at: string | null
          referred_id: string
          referrer_id: string
          rewarded_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credit_cents?: number | null
          id?: string
          qualified_at?: string | null
          referred_id: string
          referrer_id: string
          rewarded_at?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          credit_cents?: number | null
          id?: string
          qualified_at?: string | null
          referred_id?: string
          referrer_id?: string
          rewarded_at?: string | null
          status?: string
        }
        Relationships: []
      }
      simulated_scenarios: {
        Row: {
          created_at: string
          id: string
          metrics_snapshot: NonNullable<Json>
          name: string
          property_id: string | null
          scenario_data: NonNullable<Json>
          score_breakdown: NonNullable<Json>
          simulated_score: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          metrics_snapshot?: NonNullable<Json>
          name: string
          property_id?: string | null
          scenario_data?: NonNullable<Json>
          score_breakdown?: NonNullable<Json>
          simulated_score?: number
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          metrics_snapshot?: NonNullable<Json>
          name?: string
          property_id?: string | null
          scenario_data?: NonNullable<Json>
          score_breakdown?: NonNullable<Json>
          simulated_score?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "simulated_scenarios_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          cancel_at_period_end: boolean
          canceled_at: string | null
          created_at: string
          current_period_ends_at: string | null
          current_period_started_at: string | null
          id: string
          plan_code: string
          provider: string | null
          provider_customer_id: string | null
          provider_subscription_id: string | null
          status: string
          trial_ends_at: string | null
          trial_started_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cancel_at_period_end?: boolean
          canceled_at?: string | null
          created_at?: string
          current_period_ends_at?: string | null
          current_period_started_at?: string | null
          id?: string
          plan_code?: string
          provider?: string | null
          provider_customer_id?: string | null
          provider_subscription_id?: string | null
          status?: string
          trial_ends_at?: string | null
          trial_started_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          cancel_at_period_end?: boolean
          canceled_at?: string | null
          created_at?: string
          current_period_ends_at?: string | null
          current_period_started_at?: string | null
          id?: string
          plan_code?: string
          provider?: string | null
          provider_customer_id?: string | null
          provider_subscription_id?: string | null
          status?: string
          trial_ends_at?: string | null
          trial_started_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      team_invites: {
        Row: {
          created_at: string
          display_name: string
          expires_at: string
          id: string
          owner_id: string
          permissions: string[]
          profile: string
          property_ids: string[] | null
          token_hash: string
          used_at: string | null
          used_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name: string
          expires_at: string
          id?: string
          owner_id: string
          permissions?: string[]
          profile: string
          property_ids?: string[] | null
          token_hash: string
          used_at?: string | null
          used_by?: string | null
        }
        Update: {
          created_at?: string
          display_name?: string
          expires_at?: string
          id?: string
          owner_id?: string
          permissions?: string[]
          profile?: string
          property_ids?: string[] | null
          token_hash?: string
          used_at?: string | null
          used_by?: string | null
        }
        Relationships: []
      }
      team_members: {
        Row: {
          created_at: string
          display_name: string
          id: string
          member_id: string
          owner_id: string
          permissions: string[]
          profile: string
          property_ids: string[] | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name: string
          id?: string
          member_id: string
          owner_id: string
          permissions?: string[]
          profile?: string
          property_ids?: string[] | null
        }
        Update: {
          created_at?: string
          display_name?: string
          id?: string
          member_id?: string
          owner_id?: string
          permissions?: string[]
          profile?: string
          property_ids?: string[] | null
        }
        Relationships: []
      }
      trial_history: {
        Row: {
          bonus_used: boolean
          email_hash: string
          trial_ends_at: string
          trial_started_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bonus_used?: boolean
          email_hash: string
          trial_ends_at: string
          trial_started_at: string
          updated_at?: string
        }
        Update: {
          bonus_used?: boolean
          email_hash?: string
          trial_ends_at?: string
          trial_started_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      usage_events: {
        Row: {
          created_at: string
          event_type: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      claim_referral: { Args: { _code: string }; Returns: string }
      consume_rate_limit: {
        Args: { _day_limit: number; _event_type: string; _hour_limit: number }
        Returns: Json
      }
      email_hash_of: { Args: { _uid: string }; Returns: string }
      ensure_subscription: {
        Args: Record<PropertyKey, never>
        Returns: {
          cancel_at_period_end: boolean
          canceled_at: string | null
          created_at: string
          current_period_ends_at: string | null
          current_period_started_at: string | null
          id: string
          plan_code: string
          provider: string | null
          provider_customer_id: string | null
          provider_subscription_id: string | null
          status: string
          trial_ends_at: string | null
          trial_started_at: string | null
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "subscriptions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      my_bonus_used: { Args: Record<PropertyKey, never>; Returns: boolean }
      my_referral_code: { Args: Record<PropertyKey, never>; Returns: string }
      my_team: { Args: Record<PropertyKey, never>; Returns: Json }
      norm_email: { Args: { _e: string }; Returns: string }
      owns_field: { Args: { _id: string }; Returns: boolean }
      owns_lot: { Args: { _id: string }; Returns: boolean }
      owns_property: { Args: { _id: string }; Returns: boolean }
      record_audit_event: {
        Args: {
          _correlation_id?: string
          _entity_id?: string
          _entity_type?: string
          _event_type: string
          _metadata?: Json
          _property_id?: string
          _status?: string
        }
        Returns: string
      }
      record_usage_event: { Args: { _event_type: string }; Returns: undefined }
      submit_feedback: { Args: { _answers: Json; _nps: number }; Returns: Json }
      team_accept_invite: { Args: { _token: string }; Returns: Json }
      team_activity: { Args: { _days?: number }; Returns: Json }
      team_actors: { Args: Record<PropertyKey, never>; Returns: Json }
      team_add_cattle_loss: {
        Args: {
          _cause: string
          _date: string
          _head: number
          _lot: string
          _notes: string
        }
        Returns: undefined
      }
      team_add_cattle_sale: {
        Args: {
          _amount: number
          _arrobas: number
          _date: string
          _head: number
          _lot: string
        }
        Returns: undefined
      }
      team_all_perms: { Args: Record<PropertyKey, never>; Returns: string[] }
      team_can: { Args: { _owner: string; _perm: string }; Returns: boolean }
      team_cancel_invite: { Args: { _id: string }; Returns: undefined }
      team_create_invite: {
        Args: {
          _name: string
          _perms: string[]
          _profile: string
          _props?: string[]
        }
        Returns: string
      }
      team_field_prop: { Args: { _id: string }; Returns: string }
      team_is_member_of: { Args: { _owner: string }; Returns: boolean }
      team_lot_prop: { Args: { _id: string }; Returns: string }
      team_normalize_perms: { Args: { _in: string[] }; Returns: string[] }
      team_options: { Args: Record<PropertyKey, never>; Returns: Json }
      team_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      team_owns_field: {
        Args: { _id: string; _owner: string }
        Returns: boolean
      }
      team_owns_lot: { Args: { _id: string; _owner: string }; Returns: boolean }
      team_owns_property: {
        Args: { _id: string; _owner: string }
        Returns: boolean
      }
      team_profile_perms: {
        Args: { _custom: string[]; _profile: string }
        Returns: string[]
      }
      team_remove_member: { Args: { _id: string }; Returns: undefined }
      team_scope_ok: {
        Args: { _owner: string; _property: string }
        Returns: boolean
      }
      team_seat_limit: { Args: { _owner: string }; Returns: number }
      team_update_member: {
        Args: {
          _id: string
          _name: string
          _perms: string[]
          _profile: string
          _props?: string[]
          _set_props?: boolean
        }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "admin"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin"],
    },
  },
} as const
