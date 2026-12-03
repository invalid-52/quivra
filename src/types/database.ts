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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      activity_events: {
        Row: {
          created_at: string
          event_type: string
          id: string
          item_id: string | null
          owner_id: string
          payload: NonNullable<Json>
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type: string
          id?: string
          item_id?: string | null
          owner_id: string
          payload?: NonNullable<Json>
          workspace_id: string
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          item_id?: string | null
          owner_id?: string
          payload?: NonNullable<Json>
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_events_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "knowledge_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_events_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_events_workspace_id_item_id_fkey"
            columns: ["workspace_id", "item_id"]
            isOneToOne: false
            referencedRelation: "knowledge_items"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      ai_conversations: {
        Row: {
          pinned: boolean
          archived: boolean
          context_item_ids: string[]
          created_at: string
          deleted_at: string | null
          id: string
          mode: string
          owner_id: string
          title: string
          updated_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          pinned?: boolean
          archived?: boolean
          context_item_ids?: string[]
          created_at?: string
          deleted_at?: string | null
          id?: string
          mode?: string
          owner_id: string
          title?: string
          updated_at?: string
          workspace_id: string
        }
        Update: {
          pinned?: boolean
          archived?: boolean
          context_item_ids?: string[]
          created_at?: string
          deleted_at?: string | null
          id?: string
          mode?: string
          owner_id?: string
          title?: string
          updated_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_conversations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_messages: {
        Row: {
          citations: NonNullable<Json>
          content: string
          conversation_id: string
          created_at: string
          id: string
          model: string | null
          owner_id: string
          role: string
          tokens_used: number | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          citations?: NonNullable<Json>
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          model?: string | null
          owner_id: string
          role: string
          tokens_used?: number | null
          workspace_id: string
        }
        Update: {
          citations?: NonNullable<Json>
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          model?: string | null
          owner_id?: string
          role?: string
          tokens_used?: number | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_messages_workspace_id_conversation_id_fkey"
            columns: ["workspace_id", "conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "ai_messages_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_usage_records: {
        Row: {
          completion_tokens: number
          created_at: string
          error_code: string | null
          id: string
          mode: string
          model: string
          owner_id: string
          prompt_tokens: number
          status: string
          total_tokens: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          completion_tokens?: number
          created_at?: string
          error_code?: string | null
          id?: string
          mode: string
          model: string
          owner_id: string
          prompt_tokens?: number
          status: string
          total_tokens?: number
          workspace_id: string
        }
        Update: {
          completion_tokens?: number
          created_at?: string
          error_code?: string | null
          id?: string
          mode?: string
          model?: string
          owner_id?: string
          prompt_tokens?: number
          status?: string
          total_tokens?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_usage_records_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      attachments: {
        Row: {
          ai_approved: boolean
          created_at: string
          deleted_at: string | null
          extracted_text: string | null
          id: string
          item_id: string | null
          mime_type: string
          name: string
          owner_id: string
          size_bytes: number
          storage_bucket: string
          storage_path: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          ai_approved?: boolean
          created_at?: string
          deleted_at?: string | null
          extracted_text?: string | null
          id?: string
          item_id?: string | null
          mime_type: string
          name: string
          owner_id: string
          size_bytes: number
          storage_bucket?: string
          storage_path: string
          workspace_id: string
        }
        Update: {
          ai_approved?: boolean
          created_at?: string
          deleted_at?: string | null
          extracted_text?: string | null
          id?: string
          item_id?: string | null
          mime_type?: string
          name?: string
          owner_id?: string
          size_bytes?: number
          storage_bucket?: string
          storage_path?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attachments_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "knowledge_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attachments_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attachments_workspace_id_item_id_fkey"
            columns: ["workspace_id", "item_id"]
            isOneToOne: false
            referencedRelation: "knowledge_items"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      collections: {
        Row: {
          ai_excluded: boolean
          color: string
          created_at: string
          deleted_at: string | null
          description: string
          icon: string
          id: string
          name: string
          owner_id: string
          parent_id: string | null
          updated_at: string
          version: number
          workflow: string | null
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          ai_excluded?: boolean
          color?: string
          created_at?: string
          deleted_at?: string | null
          description?: string
          icon?: string
          id?: string
          name: string
          owner_id: string
          parent_id?: string | null
          updated_at?: string
          version?: number
          workflow?: string | null
          workspace_id: string
        }
        Update: {
          ai_excluded?: boolean
          color?: string
          created_at?: string
          deleted_at?: string | null
          description?: string
          icon?: string
          id?: string
          name?: string
          owner_id?: string
          parent_id?: string | null
          updated_at?: string
          version?: number
          workflow?: string | null
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "collections_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collections_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collections_workspace_id_parent_id_fkey"
            columns: ["workspace_id", "parent_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      context_capsules: {
        Row: {
          color: string
          created_at: string
          deleted_at: string | null
          description: string
          icon: string
          id: string
          item_ids: string[]
          name: string
          owner_id: string
          updated_at: string
          version: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          deleted_at?: string | null
          description?: string
          icon?: string
          id?: string
          item_ids?: string[]
          name: string
          owner_id: string
          updated_at?: string
          version?: number
          workspace_id: string
        }
        Update: {
          color?: string
          created_at?: string
          deleted_at?: string | null
          description?: string
          icon?: string
          id?: string
          item_ids?: string[]
          name?: string
          owner_id?: string
          updated_at?: string
          version?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "context_capsules_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      custom_templates: {
        Row: {
          category: string | null
          content: string
          created_at: string
          deleted_at: string | null
          description: string
          id: string
          item_type: string
          name: string
          owner_id: string
          tags: string[]
          title_prefix: string
          updated_at: string
          workflow: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          content?: string
          created_at?: string
          deleted_at?: string | null
          description?: string
          id?: string
          item_type?: string
          name: string
          owner_id: string
          tags?: string[]
          title_prefix?: string
          updated_at?: string
          workflow?: string
          workspace_id: string
        }
        Update: {
          category?: string | null
          content?: string
          created_at?: string
          deleted_at?: string | null
          description?: string
          id?: string
          item_type?: string
          name?: string
          owner_id?: string
          tags?: string[]
          title_prefix?: string
          updated_at?: string
          workflow?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "custom_templates_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      flashcards: {
        Row: {
          back: string
          created_at: string
          deck: string
          deleted_at: string | null
          due_at: string
          ease: number
          front: string
          id: string
          interval_days: number
          item_id: string | null
          last_reviewed_at: string | null
          owner_id: string
          repetitions: number
          updated_at: string
          version: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          back: string
          created_at?: string
          deck?: string
          deleted_at?: string | null
          due_at?: string
          ease?: number
          front: string
          id?: string
          interval_days?: number
          item_id?: string | null
          last_reviewed_at?: string | null
          owner_id: string
          repetitions?: number
          updated_at?: string
          version?: number
          workspace_id: string
        }
        Update: {
          back?: string
          created_at?: string
          deck?: string
          deleted_at?: string | null
          due_at?: string
          ease?: number
          front?: string
          id?: string
          interval_days?: number
          item_id?: string | null
          last_reviewed_at?: string | null
          owner_id?: string
          repetitions?: number
          updated_at?: string
          version?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "flashcards_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "knowledge_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flashcards_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "flashcards_workspace_id_item_id_fkey"
            columns: ["workspace_id", "item_id"]
            isOneToOne: false
            referencedRelation: "knowledge_items"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      item_revisions: {
        Row: {
          content: string
          created_at: string
          id: string
          item_id: string
          owner_id: string
          summary: string
          title: string
          version_number: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          item_id: string
          owner_id: string
          summary?: string
          title: string
          version_number?: number
          workspace_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          item_id?: string
          owner_id?: string
          summary?: string
          title?: string
          version_number?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "item_revisions_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "knowledge_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "item_revisions_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "item_revisions_workspace_id_item_id_fkey"
            columns: ["workspace_id", "item_id"]
            isOneToOne: false
            referencedRelation: "knowledge_items"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      knowledge_items: {
        Row: {
          accessed_at: string
          ai_restricted: boolean
          attachment_ids: string[]
          category: string | null
          checklist: Json | null
          collection_id: string | null
          completed_at: string | null
          content: string
          created_at: string
          custom_props: Json | null
          deleted_at: string | null
          event_date: string | null
          id: string
          incubator: Json | null
          language: string | null
          legacy_id: string | null
          owner_id: string
          pinned: boolean
          priority: string
          review_date: string | null
          search_vector: unknown
          source: string | null
          status: string
          tags: string[]
          title: string
          trashed_at: string | null
          type: string
          unsafe_url_notice: string | null
          updated_at: string
          url: string | null
          version: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          accessed_at?: string
          ai_restricted?: boolean
          attachment_ids?: string[]
          category?: string | null
          checklist?: Json | null
          collection_id?: string | null
          completed_at?: string | null
          content?: string
          created_at?: string
          custom_props?: Json | null
          deleted_at?: string | null
          event_date?: string | null
          id?: string
          incubator?: Json | null
          language?: string | null
          legacy_id?: string | null
          owner_id: string
          pinned?: boolean
          priority?: string
          review_date?: string | null
          search_vector?: never
          source?: string | null
          status?: string
          tags?: string[]
          title: string
          trashed_at?: string | null
          type: string
          unsafe_url_notice?: string | null
          updated_at?: string
          url?: string | null
          version?: number
          workspace_id: string
        }
        Update: {
          accessed_at?: string
          ai_restricted?: boolean
          attachment_ids?: string[]
          category?: string | null
          checklist?: Json | null
          collection_id?: string | null
          completed_at?: string | null
          content?: string
          created_at?: string
          custom_props?: Json | null
          deleted_at?: string | null
          event_date?: string | null
          id?: string
          incubator?: Json | null
          language?: string | null
          legacy_id?: string | null
          owner_id?: string
          pinned?: boolean
          priority?: string
          review_date?: string | null
          search_vector?: never
          source?: string | null
          status?: string
          tags?: string[]
          title?: string
          trashed_at?: string | null
          type?: string
          unsafe_url_notice?: string | null
          updated_at?: string
          url?: string | null
          version?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_items_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knowledge_items_workspace_id_collection_id_fkey"
            columns: ["workspace_id", "collection_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "knowledge_items_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      knowledge_links: {
        Row: {
          created_at: string
          deleted_at: string | null
          id: string
          note: string | null
          owner_id: string
          relation_type: string
          source_id: string
          target_id: string
          updated_at: string
          version: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          note?: string | null
          owner_id: string
          relation_type?: string
          source_id: string
          target_id: string
          updated_at?: string
          version?: number
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          note?: string | null
          owner_id?: string
          relation_type?: string
          source_id?: string
          target_id?: string
          updated_at?: string
          version?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "knowledge_links_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "knowledge_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knowledge_links_target_id_fkey"
            columns: ["target_id"]
            isOneToOne: false
            referencedRelation: "knowledge_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knowledge_links_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "knowledge_links_workspace_id_source_id_fkey"
            columns: ["workspace_id", "source_id"]
            isOneToOne: false
            referencedRelation: "knowledge_items"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "knowledge_links_workspace_id_target_id_fkey"
            columns: ["workspace_id", "target_id"]
            isOneToOne: false
            referencedRelation: "knowledge_items"
            referencedColumns: ["workspace_id", "id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_path: string | null
          bio: string
          created_at: string
          display_name: string
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_path?: string | null
          bio?: string
          created_at?: string
          display_name?: string
          id: string
          updated_at?: string
        }
        Update: {
          avatar_path?: string | null
          bio?: string
          created_at?: string
          display_name?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      review_logs: {
        Row: {
          card_id: string
          id: string
          new_interval: number
          owner_id: string
          previous_interval: number
          rating: string
          reviewed_at: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          card_id: string
          id?: string
          new_interval: number
          owner_id: string
          previous_interval: number
          rating: string
          reviewed_at?: string
          workspace_id: string
        }
        Update: {
          card_id?: string
          id?: string
          new_interval?: number
          owner_id?: string
          previous_interval?: number
          rating?: string
          reviewed_at?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "review_logs_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "flashcards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "review_logs_workspace_id_card_id_fkey"
            columns: ["workspace_id", "card_id"]
            isOneToOne: false
            referencedRelation: "flashcards"
            referencedColumns: ["workspace_id", "id"]
          },
          {
            foreignKeyName: "review_logs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_searches: {
        Row: {
          created_at: string
          deleted_at: string | null
          id: string
          name: string
          owner_id: string
          query: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          name: string
          owner_id: string
          query: string
          workspace_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          name?: string
          owner_id?: string
          query?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_searches_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      sync_operations: {
        Row: {
          applied_version: number | null
          base_version: number | null
          client_mutation_id: string
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          operation: string
          owner_id: string
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          applied_version?: number | null
          base_version?: number | null
          client_mutation_id: string
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          operation: string
          owner_id: string
          workspace_id: string
        }
        Update: {
          applied_version?: number | null
          base_version?: number | null
          client_mutation_id?: string
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          operation?: string
          owner_id?: string
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sync_operations_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspace_preferences: {
        Row: {
          ai_preferences: NonNullable<Json>
          owner_id: string
          preferences: NonNullable<Json>
          updated_at: string
          version: number
          workspace_id: string
        }
        ComputedFields: never
        Insert: {
          ai_preferences?: NonNullable<Json>
          owner_id: string
          preferences?: NonNullable<Json>
          updated_at?: string
          version?: number
          workspace_id: string
        }
        Update: {
          ai_preferences?: NonNullable<Json>
          owner_id?: string
          preferences?: NonNullable<Json>
          updated_at?: string
          version?: number
          workspace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "workspace_preferences_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: true
            referencedRelation: "workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      workspaces: {
        Row: {
          created_at: string
          id: string
          name: string
          owner_id: string
          schema_version: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name?: string
          owner_id: string
          schema_version?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          owner_id?: string
          schema_version?: number
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      owns_workspace: { Args: { ws_id: string }; Returns: boolean }
      purge_my_workspace_data: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      reserve_ai_request: { Args: Record<PropertyKey, never>; Returns: boolean }
      search_quivra_knowledge: {
        Args: {
          exclude_ai_restricted?: boolean
          filter_collection_id?: string
          max_results?: number
          search_query: string
          target_workspace_id: string
        }
        Returns: {
          collection_id: string
          content: string
          id: string
          rank: number
          status: string
          tags: string[]
          title: string
          type: string
          updated_at: string
        }[]
      }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  storage: {
    Tables: {
      bucket_lifecycle_states: {
        Row: {
          bucket_id: string
          claim_id: string | null
          claim_until: string | null
          continuation: Json | null
          failure_count: number
          generation: string | null
          last_completed_at: string | null
          last_error: Json | null
          last_result: Json | null
          last_started_at: string | null
          last_success_at: string | null
          next_run_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bucket_id: string
          claim_id?: string | null
          claim_until?: string | null
          continuation?: Json | null
          failure_count?: number
          generation?: string | null
          last_completed_at?: string | null
          last_error?: Json | null
          last_result?: Json | null
          last_started_at?: string | null
          last_success_at?: string | null
          next_run_at?: string | null
          updated_at?: string
        }
        Update: {
          bucket_id?: string
          claim_id?: string | null
          claim_until?: string | null
          continuation?: Json | null
          failure_count?: number
          generation?: string | null
          last_completed_at?: string | null
          last_error?: Json | null
          last_result?: Json | null
          last_started_at?: string | null
          last_success_at?: string | null
          next_run_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bucket_lifecycle_states_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: true
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
        ]
      }
      buckets: {
        Row: {
          allowed_mime_types: string[] | null
          avif_autodetection: boolean | null
          created_at: string | null
          file_size_limit: number | null
          id: string
          lifecycle_configuration: Json | null
          lifecycle_configuration_generation: string | null
          name: string
          owner: string | null
          owner_id: string | null
          public: boolean | null
          type: Database["storage"]["Enums"]["buckettype"]
          updated_at: string | null
          versioning_status: string
        }
        ComputedFields: never
        Insert: {
          allowed_mime_types?: string[] | null
          avif_autodetection?: boolean | null
          created_at?: string | null
          file_size_limit?: number | null
          id: string
          lifecycle_configuration?: Json | null
          lifecycle_configuration_generation?: string | null
          name: string
          owner?: string | null
          owner_id?: string | null
          public?: boolean | null
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string | null
          versioning_status?: string
        }
        Update: {
          allowed_mime_types?: string[] | null
          avif_autodetection?: boolean | null
          created_at?: string | null
          file_size_limit?: number | null
          id?: string
          lifecycle_configuration?: Json | null
          lifecycle_configuration_generation?: string | null
          name?: string
          owner?: string | null
          owner_id?: string | null
          public?: boolean | null
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string | null
          versioning_status?: string
        }
        Relationships: []
      }
      buckets_analytics: {
        Row: {
          created_at: string
          deleted_at: string | null
          format: string
          id: string
          name: string
          type: Database["storage"]["Enums"]["buckettype"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deleted_at?: string | null
          format?: string
          id?: string
          name: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          format?: string
          id?: string
          name?: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Relationships: []
      }
      buckets_vectors: {
        Row: {
          created_at: string
          id: string
          type: Database["storage"]["Enums"]["buckettype"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          type?: Database["storage"]["Enums"]["buckettype"]
          updated_at?: string
        }
        Relationships: []
      }
      lifecycle_abandoned_artifacts: {
        Row: {
          attempted_at: string
          bucket_id: string
          key: string
          name: string
          version: string | null
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          bucket_id: string
          key: string
          name: string
          version?: string | null
        }
        Update: {
          attempted_at?: string
          bucket_id?: string
          key?: string
          name?: string
          version?: string | null
        }
        Relationships: []
      }
      migrations: {
        Row: {
          executed_at: string | null
          hash: string
          id: number
          name: string
        }
        ComputedFields: never
        Insert: {
          executed_at?: string | null
          hash: string
          id: number
          name: string
        }
        Update: {
          executed_at?: string | null
          hash?: string
          id?: number
          name?: string
        }
        Relationships: []
      }
      objects: {
        Row: {
          archived_at: string | null
          bucket_id: string | null
          created_at: string | null
          id: string
          is_delete_marker: boolean
          is_versioned: boolean
          last_accessed_at: string | null
          metadata: Json | null
          name: string | null
          owner: string | null
          owner_id: string | null
          path_tokens: string[] | null
          updated_at: string | null
          user_metadata: Json | null
          version: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          bucket_id?: string | null
          created_at?: string | null
          id?: string
          is_delete_marker?: boolean
          is_versioned?: boolean
          last_accessed_at?: string | null
          metadata?: Json | null
          name?: string | null
          owner?: string | null
          owner_id?: string | null
          path_tokens?: never
          updated_at?: string | null
          user_metadata?: Json | null
          version?: string | null
        }
        Update: {
          archived_at?: string | null
          bucket_id?: string | null
          created_at?: string | null
          id?: string
          is_delete_marker?: boolean
          is_versioned?: boolean
          last_accessed_at?: string | null
          metadata?: Json | null
          name?: string | null
          owner?: string | null
          owner_id?: string | null
          path_tokens?: never
          updated_at?: string | null
          user_metadata?: Json | null
          version?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "objects_bucketId_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
        ]
      }
      s3_multipart_uploads: {
        Row: {
          bucket_id: string
          created_at: string
          id: string
          in_progress_size: number
          key: string
          metadata: Json | null
          owner_id: string | null
          upload_signature: string
          user_metadata: Json | null
          version: string
        }
        ComputedFields: never
        Insert: {
          bucket_id: string
          created_at?: string
          id: string
          in_progress_size?: number
          key: string
          metadata?: Json | null
          owner_id?: string | null
          upload_signature: string
          user_metadata?: Json | null
          version: string
        }
        Update: {
          bucket_id?: string
          created_at?: string
          id?: string
          in_progress_size?: number
          key?: string
          metadata?: Json | null
          owner_id?: string | null
          upload_signature?: string
          user_metadata?: Json | null
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "s3_multipart_uploads_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
        ]
      }
      s3_multipart_uploads_parts: {
        Row: {
          bucket_id: string
          created_at: string
          etag: string
          id: string
          key: string
          owner_id: string | null
          part_number: number
          size: number
          upload_id: string
          version: string
        }
        ComputedFields: never
        Insert: {
          bucket_id: string
          created_at?: string
          etag: string
          id?: string
          key: string
          owner_id?: string | null
          part_number: number
          size?: number
          upload_id: string
          version: string
        }
        Update: {
          bucket_id?: string
          created_at?: string
          etag?: string
          id?: string
          key?: string
          owner_id?: string | null
          part_number?: number
          size?: number
          upload_id?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "s3_multipart_uploads_parts_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "s3_multipart_uploads_parts_upload_id_fkey"
            columns: ["upload_id"]
            isOneToOne: false
            referencedRelation: "s3_multipart_uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      vector_indexes: {
        Row: {
          bucket_id: string
          created_at: string
          data_type: string
          dimension: number
          distance_metric: string
          id: string
          metadata_configuration: Json | null
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          bucket_id: string
          created_at?: string
          data_type: string
          dimension: number
          distance_metric: string
          id?: string
          metadata_configuration?: Json | null
          name: string
          updated_at?: string
        }
        Update: {
          bucket_id?: string
          created_at?: string
          data_type?: string
          dimension?: number
          distance_metric?: string
          id?: string
          metadata_configuration?: Json | null
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vector_indexes_bucket_id_fkey"
            columns: ["bucket_id"]
            isOneToOne: false
            referencedRelation: "buckets_vectors"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      allow_any_operation: {
        Args: { expected_operations: string[] }
        Returns: boolean
      }
      allow_only_operation: {
        Args: { expected_operation: string }
        Returns: boolean
      }
      can_insert_object: {
        Args: { bucketid: string; metadata: Json; name: string; owner: string }
        Returns: undefined
      }
      delete_lifecycle_objects: {
        Args: { object_ids: string[] }
        Returns: {
          id: string
          is_delete_marker: boolean
          metadata: Json
        }[]
      }
      extension: { Args: { name: string }; Returns: string }
      filename: { Args: { name: string }; Returns: string }
      foldername: { Args: { name: string }; Returns: string[] }
      get_common_prefix: {
        Args: { p_delimiter: string; p_key: string; p_prefix: string }
        Returns: string
      }
      get_size_by_bucket: {
        Args: { delete_markers?: string; noncurrent_versions?: string }
        Returns: {
          bucket_id: string
          size: number
        }[]
      }
      list_multipart_uploads_with_delimiter: {
        Args: {
          bucket_id: string
          delimiter_param: string
          max_keys?: number
          next_key_token?: string
          next_upload_token?: string
          prefix_param: string
          raw_prefix_param?: string
        }
        Returns: {
          created_at: string
          id: string
          key: string
        }[]
      }
      list_objects_with_delimiter: {
        Args: {
          _bucket_id: string
          delete_markers?: string
          delimiter_param: string
          max_keys?: number
          next_token?: string
          next_token_archived_at?: string
          next_token_version?: string
          noncurrent_versions?: string
          prefix_param: string
          sort_order?: string
          start_after?: string
        }
        Returns: {
          archived_at: string
          created_at: string
          id: string
          is_delete_marker: boolean
          is_versioned: boolean
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
          version: string
        }[]
      }
      operation: { Args: Record<PropertyKey, never>; Returns: string }
      reconcile_lifecycle_state: {
        Args: { policy_changed: boolean; target_bucket_id: string }
        Returns: undefined
      }
      search: {
        Args: {
          bucketname: string
          delete_markers?: string
          levels?: number
          limits?: number
          noncurrent_versions?: string
          offsets?: number
          prefix: string
          search?: string
          sortcolumn?: string
          sortorder?: string
        }
        Returns: {
          archived_at: string
          created_at: string
          id: string
          is_delete_marker: boolean
          is_versioned: boolean
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
          version: string
        }[]
      }
      search_by_timestamp: {
        Args: {
          delete_markers?: string
          noncurrent_versions?: string
          p_bucket_id: string
          p_level: number
          p_limit: number
          p_prefix: string
          p_sort_column: string
          p_sort_column_after: string
          p_sort_order: string
          p_start_after: string
          p_start_after_version?: string
        }
        Returns: {
          archived_at: string
          created_at: string
          id: string
          is_delete_marker: boolean
          is_versioned: boolean
          key: string
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
          version: string
        }[]
      }
      search_v2: {
        Args: {
          bucket_name: string
          delete_markers?: string
          levels?: number
          limits?: number
          noncurrent_versions?: string
          prefix: string
          sort_column?: string
          sort_column_after?: string
          sort_order?: string
          start_after?: string
          start_after_archived_at?: string
          start_after_is_continuation?: boolean
          start_after_version?: string
        }
        Returns: {
          archived_at: string
          created_at: string
          id: string
          is_delete_marker: boolean
          is_versioned: boolean
          key: string
          last_accessed_at: string
          metadata: Json
          name: string
          updated_at: string
          version: string
        }[]
      }
    }
    Enums: {
      buckettype: "STANDARD" | "ANALYTICS" | "VECTOR"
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
    Enums: {},
  },
  storage: {
    Enums: {
      buckettype: ["STANDARD", "ANALYTICS", "VECTOR"],
    },
  },
} as const
