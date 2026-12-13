export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      viewpoints: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          area: string;
          latitude: number;
          longitude: number;
          description: Json;
          description_text: string;
          image_url: string;
          media_path: string;
          photo_name: string;
          creator: string | null;
          captured_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          area: string;
          latitude: number;
          longitude: number;
          description: Json;
          description_text: string;
          image_url: string;
          media_path: string;
          photo_name: string;
          creator?: string | null;
          captured_at?: string | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          title?: string;
          area?: string;
          latitude?: number;
          longitude?: number;
          description?: Json;
          description_text?: string;
          image_url?: string;
          media_path?: string;
          photo_name?: string;
          creator?: string | null;
          captured_at?: string | null;
          created_at?: string;
        };
        Relationships: [];
      };
      viewpoint_images: {
        Row: {
          id: string;
          viewpoint_id: string;
          image_url: string;
          media_path: string;
          photo_name: string;
          position: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          viewpoint_id: string;
          image_url: string;
          media_path: string;
          photo_name: string;
          position: number;
          created_at?: string;
        };
        Update: {
          id?: string;
          viewpoint_id?: string;
          image_url?: string;
          media_path?: string;
          photo_name?: string;
          position?: number;
          created_at?: string;
        };
        Relationships: [];
      };
      categories: {
        Row: { value: string; label: string; group_key: string };
        Insert: { value: string; label: string; group_key: string };
        Update: { value?: string; label?: string; group_key?: string };
        Relationships: [];
      };
      viewpoint_categories: {
        Row: { viewpoint_id: string; category_value: string };
        Insert: { viewpoint_id: string; category_value: string };
        Update: { viewpoint_id?: string; category_value?: string };
        Relationships: [];
      };
      saved_viewpoints: {
        Row: { user_id: string; viewpoint_id: string; created_at: string };
        Insert: { user_id: string; viewpoint_id: string; created_at?: string };
        Update: {
          user_id?: string;
          viewpoint_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      viewpoint_visits: {
        Row: { user_id: string; viewpoint_id: string; visited_at: string };
        Insert: {
          user_id: string;
          viewpoint_id: string;
          visited_at?: string;
        };
        Update: {
          user_id?: string;
          viewpoint_id?: string;
          visited_at?: string;
        };
        Relationships: [];
      };
      saved_collections: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          created_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          title?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      saved_collection_viewpoints: {
        Row: {
          user_id: string;
          collection_id: string;
          viewpoint_id: string;
          created_at: string;
        };
        Insert: {
          user_id: string;
          collection_id: string;
          viewpoint_id: string;
          created_at?: string;
        };
        Update: {
          user_id?: string;
          collection_id?: string;
          viewpoint_id?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      viewpoint_reviews: {
        Row: {
          viewpoint_id: string;
          user_id: string;
          rating: number;
          comment: string;
          author_name: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          viewpoint_id: string;
          user_id: string;
          rating: number;
          comment: string;
          author_name: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          viewpoint_id?: string;
          user_id?: string;
          rating?: number;
          comment?: string;
          author_name?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
