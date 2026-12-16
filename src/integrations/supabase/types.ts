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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      daily_games: {
        Row: {
          app_id: number
          created_at: string
          game_date: string
          name: string
          reviews: Json | null
          source: string
        }
        ComputedFields: never
        Insert: {
          app_id: number
          created_at?: string
          game_date: string
          name: string
          reviews?: Json | null
          source?: string
        }
        Update: {
          app_id?: number
          created_at?: string
          game_date?: string
          name?: string
          reviews?: Json | null
          source?: string
        }
        Relationships: []
      }
      endless_rounds: {
        Row: {
          app_id: number
          challenge_id: string | null
          created_at: string
          finished_at: string | null
          guess_count: number
          guesses: NonNullable<Json>
          id: string
          name: string
          player_id: string
          reviews: NonNullable<Json>
          status: string
        }
        ComputedFields: never
        Insert: {
          app_id: number
          challenge_id?: string | null
          created_at?: string
          finished_at?: string | null
          guess_count?: number
          guesses?: NonNullable<Json>
          id?: string
          name: string
          player_id: string
          reviews: NonNullable<Json>
          status?: string
        }
        Update: {
          app_id?: number
          challenge_id?: string | null
          created_at?: string
          finished_at?: string | null
          guess_count?: number
          guesses?: NonNullable<Json>
          id?: string
          name?: string
          player_id?: string
          reviews?: NonNullable<Json>
          status?: string
        }
        Relationships: []
      }
      games: {
        Row: {
          active: boolean
          app_id: number
          created_at: string
          name: string
          reviews: Json | null
          reviews_fetched_at: string | null
          tier: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          app_id: number
          created_at?: string
          name: string
          reviews?: Json | null
          reviews_fetched_at?: string | null
          tier?: string
        }
        Update: {
          active?: boolean
          app_id?: number
          created_at?: string
          name?: string
          reviews?: Json | null
          reviews_fetched_at?: string | null
          tier?: string
        }
        Relationships: []
      }
      player_games: {
        Row: {
          created_at: string
          finished_at: string | null
          game_date: string
          guess_count: number
          guesses: NonNullable<Json>
          player_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          finished_at?: string | null
          game_date: string
          guess_count?: number
          guesses?: NonNullable<Json>
          player_id: string
          status?: string
        }
        Update: {
          created_at?: string
          finished_at?: string | null
          game_date?: string
          guess_count?: number
          guesses?: NonNullable<Json>
          player_id?: string
          status?: string
        }
        Relationships: []
      }
      player_stats: {
        Row: {
          current_streak: number
          distribution: NonNullable<Json>
          endless_max_streak: number
          endless_played: number
          endless_streak: number
          endless_won: number
          last_played_date: string | null
          max_streak: number
          played: number
          player_id: string
          updated_at: string
          won: number
        }
        ComputedFields: never
        Insert: {
          current_streak?: number
          distribution?: NonNullable<Json>
          endless_max_streak?: number
          endless_played?: number
          endless_streak?: number
          endless_won?: number
          last_played_date?: string | null
          max_streak?: number
          played?: number
          player_id: string
          updated_at?: string
          won?: number
        }
        Update: {
          current_streak?: number
          distribution?: NonNullable<Json>
          endless_max_streak?: number
          endless_played?: number
          endless_streak?: number
          endless_won?: number
          last_played_date?: string | null
          max_streak?: number
          played?: number
          player_id?: string
          updated_at?: string
          won?: number
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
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
      claim_first_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "user"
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
      app_role: ["admin", "user"],
    },
  },
} as const
