
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "appointments": {
                  Row: {
                    "arrived_at": string | null,"block_end": string,"cancel_reason": string | null,"cancelled_at": string | null,"cancelled_by": string | null,"completed_at": string | null,"concern": string | null,"created_at": string,"created_by": string | null,"doctor_id": string,"end_at": string,"fee_paise": number,"feedback_requested_at": string | null,"google_event_id": string | null,"hold_expires_at": string | null,"id": string,"internal_notes": string | null,"locale": string,"manage_token_hash": string | null,"mode": Database["public"]['Enums']["consult_mode"],"patient_id": string,"payment_mode": Database["public"]['Enums']["payment_mode"],"ref": string,"reminder_24h_sent_at": string | null,"reminder_2h_sent_at": string | null,"rescheduled_from": string | null,"service_id": string,"source": Database["public"]['Enums']["appointment_source"],"start_at": string,"status": Database["public"]['Enums']["appointment_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "arrived_at"?: string | null,"block_end": string,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"completed_at"?: string | null,"concern"?: string | null,"created_at"?: string,"created_by"?: string | null,"doctor_id": string,"end_at": string,"fee_paise"?: number,"feedback_requested_at"?: string | null,"google_event_id"?: string | null,"hold_expires_at"?: string | null,"id"?: string,"internal_notes"?: string | null,"locale"?: string,"manage_token_hash"?: string | null,"mode"?: Database["public"]['Enums']["consult_mode"],"patient_id": string,"payment_mode"?: Database["public"]['Enums']["payment_mode"],"ref"?: string,"reminder_24h_sent_at"?: string | null,"reminder_2h_sent_at"?: string | null,"rescheduled_from"?: string | null,"service_id": string,"source"?: Database["public"]['Enums']["appointment_source"],"start_at": string,"status"?: Database["public"]['Enums']["appointment_status"],"updated_at"?: string
                  }
                  Update: {
                    "arrived_at"?: string | null,"block_end"?: string,"cancel_reason"?: string | null,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"completed_at"?: string | null,"concern"?: string | null,"created_at"?: string,"created_by"?: string | null,"doctor_id"?: string,"end_at"?: string,"fee_paise"?: number,"feedback_requested_at"?: string | null,"google_event_id"?: string | null,"hold_expires_at"?: string | null,"id"?: string,"internal_notes"?: string | null,"locale"?: string,"manage_token_hash"?: string | null,"mode"?: Database["public"]['Enums']["consult_mode"],"patient_id"?: string,"payment_mode"?: Database["public"]['Enums']["payment_mode"],"ref"?: string,"reminder_24h_sent_at"?: string | null,"reminder_2h_sent_at"?: string | null,"rescheduled_from"?: string | null,"service_id"?: string,"source"?: Database["public"]['Enums']["appointment_source"],"start_at"?: string,"status"?: Database["public"]['Enums']["appointment_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "appointments_doctor_id_fkey"
      columns: ["doctor_id"]
isOneToOne: false
      referencedRelation: "doctors"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointments_patient_id_fkey"
      columns: ["patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointments_rescheduled_from_fkey"
      columns: ["rescheduled_from"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "appointments_service_id_fkey"
      columns: ["service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_email": string | null,"actor_id": string | null,"after": Json | null,"before": Json | null,"created_at": string,"entity": string,"entity_id": string | null,"id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_email"?: string | null,"actor_id"?: string | null,"after"?: Json | null,"before"?: Json | null,"created_at"?: string,"entity": string,"entity_id"?: string | null,"id"?: number
                  }
                  Update: {
                    "action"?: string,"actor_email"?: string | null,"actor_id"?: string | null,"after"?: Json | null,"before"?: Json | null,"created_at"?: string,"entity"?: string,"entity_id"?: string | null,"id"?: number
                  }
                  Relationships: [
                    
                  ]
                },"availability_rules": {
                  Row: {
                    "active": boolean,"created_at": string,"doctor_id": string,"end_time": string,"id": string,"slot_minutes": number,"start_time": string,"weekday": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"doctor_id": string,"end_time": string,"id"?: string,"slot_minutes"?: number,"start_time": string,"weekday": number
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"doctor_id"?: string,"end_time"?: string,"id"?: string,"slot_minutes"?: number,"start_time"?: string,"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "availability_rules_doctor_id_fkey"
      columns: ["doctor_id"]
isOneToOne: false
      referencedRelation: "doctors"
      referencedColumns: ["id"]
    }
                  ]
                },"blog_categories": {
                  Row: {
                    "brand": Database["public"]['Enums']["brand_line"],"created_at": string,"description": Json | null,"id": string,"name": NonNullable<Json>,"slug": string,"sort": number
                  }
                  ComputedFields: never
                  Insert: {
                    "brand"?: Database["public"]['Enums']["brand_line"],"created_at"?: string,"description"?: Json | null,"id"?: string,"name": NonNullable<Json>,"slug": string,"sort"?: number
                  }
                  Update: {
                    "brand"?: Database["public"]['Enums']["brand_line"],"created_at"?: string,"description"?: Json | null,"id"?: string,"name"?: NonNullable<Json>,"slug"?: string,"sort"?: number
                  }
                  Relationships: [
                    
                  ]
                },"blog_post_categories": {
                  Row: {
                    "category_id": string,"post_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category_id": string,"post_id": string
                  }
                  Update: {
                    "category_id"?: string,"post_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "blog_post_categories_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "blog_categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "blog_post_categories_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "blog_posts"
      referencedColumns: ["id"]
    }
                  ]
                },"blog_posts": {
                  Row: {
                    "author_id": string | null,"content": Json | null,"content_html": string | null,"content_text": string | null,"cover_alt": string | null,"cover_image": string | null,"created_at": string,"created_by": string | null,"excerpt": string | null,"faqs": NonNullable<Json>,"id": string,"locale": string,"published_at": string | null,"reading_minutes": number,"reviewed_at": string | null,"reviewed_by": string | null,"search": unknown,"seo_description": string | null,"seo_title": string | null,"slug": string,"status": Database["public"]['Enums']["content_status"],"tags": (string)[],"title": string,"toc": NonNullable<Json>,"translation_group": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"content"?: Json | null,"content_html"?: string | null,"content_text"?: string | null,"cover_alt"?: string | null,"cover_image"?: string | null,"created_at"?: string,"created_by"?: string | null,"excerpt"?: string | null,"faqs"?: NonNullable<Json>,"id"?: string,"locale": string,"published_at"?: string | null,"reading_minutes"?: number,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"search"?: never,"seo_description"?: string | null,"seo_title"?: string | null,"slug": string,"status"?: Database["public"]['Enums']["content_status"],"tags"?: (string)[],"title": string,"toc"?: NonNullable<Json>,"translation_group"?: string,"updated_at"?: string
                  }
                  Update: {
                    "author_id"?: string | null,"content"?: Json | null,"content_html"?: string | null,"content_text"?: string | null,"cover_alt"?: string | null,"cover_image"?: string | null,"created_at"?: string,"created_by"?: string | null,"excerpt"?: string | null,"faqs"?: NonNullable<Json>,"id"?: string,"locale"?: string,"published_at"?: string | null,"reading_minutes"?: number,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"search"?: never,"seo_description"?: string | null,"seo_title"?: string | null,"slug"?: string,"status"?: Database["public"]['Enums']["content_status"],"tags"?: (string)[],"title"?: string,"toc"?: NonNullable<Json>,"translation_group"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "blog_posts_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "doctors"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "blog_posts_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "doctors"
      referencedColumns: ["id"]
    }
                  ]
                },"content_pages": {
                  Row: {
                    "body": NonNullable<Json>,"brand": Database["public"]['Enums']["brand_line"],"created_at": string,"headline": string | null,"hero_image": string | null,"icon": string | null,"id": string,"locale": string,"needs_review": boolean,"related_slugs": (string)[],"reviewed_at": string | null,"reviewed_by": string | null,"seo_description": string | null,"seo_title": string | null,"slug": string,"sort": number,"status": string,"summary": string | null,"title": string,"translation_group": string,"type": Database["public"]['Enums']["page_type"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: NonNullable<Json>,"brand"?: Database["public"]['Enums']["brand_line"],"created_at"?: string,"headline"?: string | null,"hero_image"?: string | null,"icon"?: string | null,"id"?: string,"locale": string,"needs_review"?: boolean,"related_slugs"?: (string)[],"reviewed_at"?: string | null,"reviewed_by"?: string | null,"seo_description"?: string | null,"seo_title"?: string | null,"slug": string,"sort"?: number,"status"?: string,"summary"?: string | null,"title": string,"translation_group"?: string,"type": Database["public"]['Enums']["page_type"],"updated_at"?: string
                  }
                  Update: {
                    "body"?: NonNullable<Json>,"brand"?: Database["public"]['Enums']["brand_line"],"created_at"?: string,"headline"?: string | null,"hero_image"?: string | null,"icon"?: string | null,"id"?: string,"locale"?: string,"needs_review"?: boolean,"related_slugs"?: (string)[],"reviewed_at"?: string | null,"reviewed_by"?: string | null,"seo_description"?: string | null,"seo_title"?: string | null,"slug"?: string,"sort"?: number,"status"?: string,"summary"?: string | null,"title"?: string,"translation_group"?: string,"type"?: Database["public"]['Enums']["page_type"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "content_pages_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "doctors"
      referencedColumns: ["id"]
    }
                  ]
                },"doctors": {
                  Row: {
                    "active": boolean,"bio": Json | null,"buffer_min": number,"created_at": string,"daily_cap": number | null,"google_calendar_id": string | null,"horizon_days": number,"id": string,"languages": (string)[],"lead_time_min": number,"name": NonNullable<Json>,"photo_url": string | null,"qualifications": (string)[],"registration_no": string | null,"slug": string,"sort": number,"title": Json | null,"updated_at": string,"years_experience": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"bio"?: Json | null,"buffer_min"?: number,"created_at"?: string,"daily_cap"?: number | null,"google_calendar_id"?: string | null,"horizon_days"?: number,"id"?: string,"languages"?: (string)[],"lead_time_min"?: number,"name": NonNullable<Json>,"photo_url"?: string | null,"qualifications"?: (string)[],"registration_no"?: string | null,"slug": string,"sort"?: number,"title"?: Json | null,"updated_at"?: string,"years_experience"?: number | null
                  }
                  Update: {
                    "active"?: boolean,"bio"?: Json | null,"buffer_min"?: number,"created_at"?: string,"daily_cap"?: number | null,"google_calendar_id"?: string | null,"horizon_days"?: number,"id"?: string,"languages"?: (string)[],"lead_time_min"?: number,"name"?: NonNullable<Json>,"photo_url"?: string | null,"qualifications"?: (string)[],"registration_no"?: string | null,"slug"?: string,"sort"?: number,"title"?: Json | null,"updated_at"?: string,"years_experience"?: number | null
                  }
                  Relationships: [
                    
                  ]
                },"document_counters": {
                  Row: {
                    "fy": string,"last_no": number,"series": string
                  }
                  ComputedFields: never
                  Insert: {
                    "fy": string,"last_no"?: number,"series": string
                  }
                  Update: {
                    "fy"?: string,"last_no"?: number,"series"?: string
                  }
                  Relationships: [
                    
                  ]
                },"enquiries": {
                  Row: {
                    "appointment_id": string | null,"assigned_to": string | null,"concern": string | null,"consent": boolean,"created_at": string,"email": string | null,"id": string,"locale": string,"message": string | null,"name": string,"notes": string | null,"phone": string,"preferred_time": string | null,"source_page": string | null,"status": Database["public"]['Enums']["enquiry_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_id"?: string | null,"assigned_to"?: string | null,"concern"?: string | null,"consent"?: boolean,"created_at"?: string,"email"?: string | null,"id"?: string,"locale"?: string,"message"?: string | null,"name": string,"notes"?: string | null,"phone": string,"preferred_time"?: string | null,"source_page"?: string | null,"status"?: Database["public"]['Enums']["enquiry_status"],"updated_at"?: string
                  }
                  Update: {
                    "appointment_id"?: string | null,"assigned_to"?: string | null,"concern"?: string | null,"consent"?: boolean,"created_at"?: string,"email"?: string | null,"id"?: string,"locale"?: string,"message"?: string | null,"name"?: string,"notes"?: string | null,"phone"?: string,"preferred_time"?: string | null,"source_page"?: string | null,"status"?: Database["public"]['Enums']["enquiry_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "enquiries_appointment_id_fkey"
      columns: ["appointment_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "enquiries_assigned_to_fkey"
      columns: ["assigned_to"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["user_id"]
    }
                  ]
                },"google_review_snapshots": {
                  Row: {
                    "error": string | null,"fetched_at": string,"id": number,"place_url": string | null,"rating": number | null,"reviews": NonNullable<Json>,"total": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "error"?: string | null,"fetched_at"?: string,"id"?: number,"place_url"?: string | null,"rating"?: number | null,"reviews"?: NonNullable<Json>,"total"?: number | null
                  }
                  Update: {
                    "error"?: string | null,"fetched_at"?: string,"id"?: number,"place_url"?: string | null,"rating"?: number | null,"reviews"?: NonNullable<Json>,"total"?: number | null
                  }
                  Relationships: [
                    
                  ]
                },"invoices": {
                  Row: {
                    "appointment_id": string | null,"bill_to": NonNullable<Json>,"cgst_paise": number,"fy": string,"id": string,"igst_paise": number,"issued_at": string,"kind": string,"line_items": NonNullable<Json>,"number": string,"original_invoice_id": string | null,"patient_id": string | null,"payment_id": string | null,"pdf_path": string | null,"place_of_supply": string | null,"refund_id": string | null,"seller": NonNullable<Json>,"seq": number,"series": string,"sgst_paise": number,"subtotal_paise": number,"total_paise": number
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_id"?: string | null,"bill_to": NonNullable<Json>,"cgst_paise"?: number,"fy": string,"id"?: string,"igst_paise"?: number,"issued_at"?: string,"kind"?: string,"line_items": NonNullable<Json>,"number": string,"original_invoice_id"?: string | null,"patient_id"?: string | null,"payment_id"?: string | null,"pdf_path"?: string | null,"place_of_supply"?: string | null,"refund_id"?: string | null,"seller": NonNullable<Json>,"seq": number,"series": string,"sgst_paise"?: number,"subtotal_paise": number,"total_paise": number
                  }
                  Update: {
                    "appointment_id"?: string | null,"bill_to"?: NonNullable<Json>,"cgst_paise"?: number,"fy"?: string,"id"?: string,"igst_paise"?: number,"issued_at"?: string,"kind"?: string,"line_items"?: NonNullable<Json>,"number"?: string,"original_invoice_id"?: string | null,"patient_id"?: string | null,"payment_id"?: string | null,"pdf_path"?: string | null,"place_of_supply"?: string | null,"refund_id"?: string | null,"seller"?: NonNullable<Json>,"seq"?: number,"series"?: string,"sgst_paise"?: number,"subtotal_paise"?: number,"total_paise"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoices_appointment_id_fkey"
      columns: ["appointment_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_original_invoice_id_fkey"
      columns: ["original_invoice_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_patient_id_fkey"
      columns: ["patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invoices_refund_id_fkey"
      columns: ["refund_id"]
isOneToOne: false
      referencedRelation: "refunds"
      referencedColumns: ["id"]
    }
                  ]
                },"media": {
                  Row: {
                    "album": string,"alt": NonNullable<Json>,"caption": NonNullable<Json>,"created_at": string,"created_by": string | null,"height": number | null,"id": string,"in_gallery": boolean,"path": string,"sort": number,"url": string,"width": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "album"?: string,"alt"?: NonNullable<Json>,"caption"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"height"?: number | null,"id"?: string,"in_gallery"?: boolean,"path": string,"sort"?: number,"url": string,"width"?: number | null
                  }
                  Update: {
                    "album"?: string,"alt"?: NonNullable<Json>,"caption"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"height"?: number | null,"id"?: string,"in_gallery"?: boolean,"path"?: string,"sort"?: number,"url"?: string,"width"?: number | null
                  }
                  Relationships: [
                    
                  ]
                },"notification_log": {
                  Row: {
                    "appointment_id": string | null,"attempts": number,"channel": Database["public"]['Enums']["notification_channel"],"created_at": string,"error": string | null,"id": string,"payload": NonNullable<Json>,"payment_id": string | null,"provider_message_id": string | null,"recipient": string,"status": Database["public"]['Enums']["notification_status"],"template": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_id"?: string | null,"attempts"?: number,"channel": Database["public"]['Enums']["notification_channel"],"created_at"?: string,"error"?: string | null,"id"?: string,"payload"?: NonNullable<Json>,"payment_id"?: string | null,"provider_message_id"?: string | null,"recipient": string,"status"?: Database["public"]['Enums']["notification_status"],"template": string,"updated_at"?: string
                  }
                  Update: {
                    "appointment_id"?: string | null,"attempts"?: number,"channel"?: Database["public"]['Enums']["notification_channel"],"created_at"?: string,"error"?: string | null,"id"?: string,"payload"?: NonNullable<Json>,"payment_id"?: string | null,"provider_message_id"?: string | null,"recipient"?: string,"status"?: Database["public"]['Enums']["notification_status"],"template"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_log_appointment_id_fkey"
      columns: ["appointment_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notification_log_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    }
                  ]
                },"patients": {
                  Row: {
                    "created_at": string,"email": string | null,"id": string,"locale": string,"name": string,"notes": string | null,"phone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email"?: string | null,"id"?: string,"locale"?: string,"name": string,"notes"?: string | null,"phone": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string | null,"id"?: string,"locale"?: string,"name"?: string,"notes"?: string | null,"phone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"payment_events": {
                  Row: {
                    "error": string | null,"event": string,"id": string,"payload": NonNullable<Json>,"processed_at": string | null,"received_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "error"?: string | null,"event": string,"id": string,"payload": NonNullable<Json>,"processed_at"?: string | null,"received_at"?: string
                  }
                  Update: {
                    "error"?: string | null,"event"?: string,"id"?: string,"payload"?: NonNullable<Json>,"processed_at"?: string | null,"received_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"payments": {
                  Row: {
                    "amount_paise": number,"appointment_id": string | null,"attempts": number,"created_at": string,"created_by": string | null,"currency": string,"failure_reason": string | null,"id": string,"link_expires_at": string | null,"method": string | null,"paid_at": string | null,"patient_id": string | null,"payment_link_url": string | null,"provider": string,"purpose": string,"razorpay_order_id": string | null,"razorpay_payment_id": string | null,"razorpay_payment_link_id": string | null,"receipt_sent_at": string | null,"refunded_paise": number,"status": Database["public"]['Enums']["payment_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paise": number,"appointment_id"?: string | null,"attempts"?: number,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"failure_reason"?: string | null,"id"?: string,"link_expires_at"?: string | null,"method"?: string | null,"paid_at"?: string | null,"patient_id"?: string | null,"payment_link_url"?: string | null,"provider"?: string,"purpose"?: string,"razorpay_order_id"?: string | null,"razorpay_payment_id"?: string | null,"razorpay_payment_link_id"?: string | null,"receipt_sent_at"?: string | null,"refunded_paise"?: number,"status"?: Database["public"]['Enums']["payment_status"],"updated_at"?: string
                  }
                  Update: {
                    "amount_paise"?: number,"appointment_id"?: string | null,"attempts"?: number,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"failure_reason"?: string | null,"id"?: string,"link_expires_at"?: string | null,"method"?: string | null,"paid_at"?: string | null,"patient_id"?: string | null,"payment_link_url"?: string | null,"provider"?: string,"purpose"?: string,"razorpay_order_id"?: string | null,"razorpay_payment_id"?: string | null,"razorpay_payment_link_id"?: string | null,"receipt_sent_at"?: string | null,"refunded_paise"?: number,"status"?: Database["public"]['Enums']["payment_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_appointment_id_fkey"
      columns: ["appointment_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payments_patient_id_fkey"
      columns: ["patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id"]
    }
                  ]
                },"rate_limits": {
                  Row: {
                    "hits": number,"key": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "hits"?: number,"key": string,"window_start"?: string
                  }
                  Update: {
                    "hits"?: number,"key"?: string,"window_start"?: string
                  }
                  Relationships: [
                    
                  ]
                },"refunds": {
                  Row: {
                    "amount_paise": number,"created_at": string,"created_by": string | null,"id": string,"notified_at": string | null,"payment_id": string,"processed_at": string | null,"razorpay_refund_id": string | null,"reason": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paise": number,"created_at"?: string,"created_by"?: string | null,"id"?: string,"notified_at"?: string | null,"payment_id": string,"processed_at"?: string | null,"razorpay_refund_id"?: string | null,"reason"?: string | null,"status"?: string
                  }
                  Update: {
                    "amount_paise"?: number,"created_at"?: string,"created_by"?: string | null,"id"?: string,"notified_at"?: string | null,"payment_id"?: string,"processed_at"?: string | null,"razorpay_refund_id"?: string | null,"reason"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "refunds_payment_id_fkey"
      columns: ["payment_id"]
isOneToOne: false
      referencedRelation: "payments"
      referencedColumns: ["id"]
    }
                  ]
                },"results_cases": {
                  Row: {
                    "after_private_path": string | null,"after_public_url": string | null,"before_private_path": string | null,"before_public_url": string | null,"brand": Database["public"]['Enums']["brand_line"],"condition_slug": string | null,"consent_date": string | null,"consent_doc_path": string | null,"consent_on_file": boolean,"consent_scope": (string)[],"consent_withdrawn_at": string | null,"created_at": string,"created_by": string | null,"duration_weeks": number | null,"id": string,"published": boolean,"published_at": string | null,"sort": number,"summary": NonNullable<Json>,"title": NonNullable<Json>,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "after_private_path"?: string | null,"after_public_url"?: string | null,"before_private_path"?: string | null,"before_public_url"?: string | null,"brand": Database["public"]['Enums']["brand_line"],"condition_slug"?: string | null,"consent_date"?: string | null,"consent_doc_path"?: string | null,"consent_on_file"?: boolean,"consent_scope"?: (string)[],"consent_withdrawn_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"duration_weeks"?: number | null,"id"?: string,"published"?: boolean,"published_at"?: string | null,"sort"?: number,"summary"?: NonNullable<Json>,"title": NonNullable<Json>,"updated_at"?: string
                  }
                  Update: {
                    "after_private_path"?: string | null,"after_public_url"?: string | null,"before_private_path"?: string | null,"before_public_url"?: string | null,"brand"?: Database["public"]['Enums']["brand_line"],"condition_slug"?: string | null,"consent_date"?: string | null,"consent_doc_path"?: string | null,"consent_on_file"?: boolean,"consent_scope"?: (string)[],"consent_withdrawn_at"?: string | null,"created_at"?: string,"created_by"?: string | null,"duration_weeks"?: number | null,"id"?: string,"published"?: boolean,"published_at"?: string | null,"sort"?: number,"summary"?: NonNullable<Json>,"title"?: NonNullable<Json>,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"services": {
                  Row: {
                    "active": boolean,"brand": Database["public"]['Enums']["brand_line"],"created_at": string,"description": Json | null,"duration_min": number,"fee_paise": number,"gst_rate": number,"id": string,"modes": (Database["public"]['Enums']["consult_mode"])[],"name": NonNullable<Json>,"payment_options": string,"sac_code": string,"show_online": boolean,"slug": string,"sort": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"brand"?: Database["public"]['Enums']["brand_line"],"created_at"?: string,"description"?: Json | null,"duration_min"?: number,"fee_paise"?: number,"gst_rate"?: number,"id"?: string,"modes"?: (Database["public"]['Enums']["consult_mode"])[],"name": NonNullable<Json>,"payment_options"?: string,"sac_code"?: string,"show_online"?: boolean,"slug": string,"sort"?: number,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"brand"?: Database["public"]['Enums']["brand_line"],"created_at"?: string,"description"?: Json | null,"duration_min"?: number,"fee_paise"?: number,"gst_rate"?: number,"id"?: string,"modes"?: (Database["public"]['Enums']["consult_mode"])[],"name"?: NonNullable<Json>,"payment_options"?: string,"sac_code"?: string,"show_online"?: boolean,"slug"?: string,"sort"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"settings": {
                  Row: {
                    "key": string,"updated_at": string,"updated_by": string | null,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"updated_at"?: string,"updated_by"?: string | null,"value": NonNullable<Json>
                  }
                  Update: {
                    "key"?: string,"updated_at"?: string,"updated_by"?: string | null,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"staff": {
                  Row: {
                    "active": boolean,"created_at": string,"doctor_id": string | null,"email": string,"full_name": string,"role": Database["public"]['Enums']["staff_role"],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"doctor_id"?: string | null,"email": string,"full_name": string,"role": Database["public"]['Enums']["staff_role"],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"doctor_id"?: string | null,"email"?: string,"full_name"?: string,"role"?: Database["public"]['Enums']["staff_role"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "staff_doctor_id_fkey"
      columns: ["doctor_id"]
isOneToOne: false
      referencedRelation: "doctors"
      referencedColumns: ["id"]
    }
                  ]
                },"testimonials": {
                  Row: {
                    "appointment_id": string | null,"approved_at": string | null,"approved_by": string | null,"body": string | null,"brand": Database["public"]['Enums']["brand_line"],"city": string | null,"condition_slug": string | null,"created_at": string,"display_name": string,"featured": boolean,"id": string,"is_sample": boolean,"locale": string,"patient_id": string | null,"patient_name": string,"publish_consent": boolean,"rating": number | null,"source": string,"status": string,"youtube_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "appointment_id"?: string | null,"approved_at"?: string | null,"approved_by"?: string | null,"body"?: string | null,"brand"?: Database["public"]['Enums']["brand_line"],"city"?: string | null,"condition_slug"?: string | null,"created_at"?: string,"display_name": string,"featured"?: boolean,"id"?: string,"is_sample"?: boolean,"locale"?: string,"patient_id"?: string | null,"patient_name": string,"publish_consent"?: boolean,"rating"?: number | null,"source"?: string,"status"?: string,"youtube_id"?: string | null
                  }
                  Update: {
                    "appointment_id"?: string | null,"approved_at"?: string | null,"approved_by"?: string | null,"body"?: string | null,"brand"?: Database["public"]['Enums']["brand_line"],"city"?: string | null,"condition_slug"?: string | null,"created_at"?: string,"display_name"?: string,"featured"?: boolean,"id"?: string,"is_sample"?: boolean,"locale"?: string,"patient_id"?: string | null,"patient_name"?: string,"publish_consent"?: boolean,"rating"?: number | null,"source"?: string,"status"?: string,"youtube_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "testimonials_appointment_id_fkey"
      columns: ["appointment_id"]
isOneToOne: false
      referencedRelation: "appointments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "testimonials_patient_id_fkey"
      columns: ["patient_id"]
isOneToOne: false
      referencedRelation: "patients"
      referencedColumns: ["id"]
    }
                  ]
                },"time_off": {
                  Row: {
                    "created_at": string,"created_by": string | null,"doctor_id": string | null,"ends_at": string,"id": string,"reason": string | null,"starts_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"doctor_id"?: string | null,"ends_at": string,"id"?: string,"reason"?: string | null,"starts_at": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"doctor_id"?: string | null,"ends_at"?: string,"id"?: string,"reason"?: string | null,"starts_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "time_off_doctor_id_fkey"
      columns: ["doctor_id"]
isOneToOne: false
      referencedRelation: "doctors"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "book_appointment":
{ Args: { "p_concern": string,"p_created_by"?: string,"p_doctor_id": string,"p_email": string,"p_hold_minutes": number,"p_locale"?: string,"p_mode": Database["public"]['Enums']["consult_mode"],"p_patient_name": string,"p_payment_mode": Database["public"]['Enums']["payment_mode"],"p_phone": string,"p_rescheduled_from"?: string,"p_service_id": string,"p_source": Database["public"]['Enums']["appointment_source"],"p_start_at": string,"p_token_hash": string }; Returns: {
              "arrived_at": string | null,
"block_end": string,
"cancel_reason": string | null,
"cancelled_at": string | null,
"cancelled_by": string | null,
"completed_at": string | null,
"concern": string | null,
"created_at": string,
"created_by": string | null,
"doctor_id": string,
"end_at": string,
"fee_paise": number,
"feedback_requested_at": string | null,
"google_event_id": string | null,
"hold_expires_at": string | null,
"id": string,
"internal_notes": string | null,
"locale": string,
"manage_token_hash": string | null,
"mode": Database["public"]['Enums']["consult_mode"],
"patient_id": string,
"payment_mode": Database["public"]['Enums']["payment_mode"],
"ref": string,
"reminder_24h_sent_at": string | null,
"reminder_2h_sent_at": string | null,
"rescheduled_from": string | null,
"service_id": string,
"source": Database["public"]['Enums']["appointment_source"],
"start_at": string,
"status": Database["public"]['Enums']["appointment_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "appointments"
        isOneToOne: true
        isSetofReturn: false
      } },
"expire_stale_holds":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"has_role":
{ Args: { "roles": (Database["public"]['Enums']["staff_role"])[] }; Returns: boolean
                           },
"hit_rate_limit":
{ Args: { "p_key": string,"p_max": number,"p_window_seconds": number }; Returns: boolean
                           },
"is_staff":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"issue_document":
{ Args: { "p_doc": Json,"p_fy": string,"p_kind": string,"p_payment_id": string,"p_prefix": string,"p_refund_id": string,"p_series": string }; Returns: Json
                           },
"next_document_number":
{ Args: { "p_fy": string,"p_series": string }; Returns: number
                           },
"record_payment_failure":
{ Args: { "p_id": string,"p_provider_payment_id": string,"p_reason": string }; Returns: {
              "amount_paise": number,
"appointment_id": string | null,
"attempts": number,
"created_at": string,
"created_by": string | null,
"currency": string,
"failure_reason": string | null,
"id": string,
"link_expires_at": string | null,
"method": string | null,
"paid_at": string | null,
"patient_id": string | null,
"payment_link_url": string | null,
"provider": string,
"purpose": string,
"razorpay_order_id": string | null,
"razorpay_payment_id": string | null,
"razorpay_payment_link_id": string | null,
"receipt_sent_at": string | null,
"refunded_paise": number,
"status": Database["public"]['Enums']["payment_status"],
"updated_at": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "payments"
        isOneToOne: false
        isSetofReturn: true
      } },
"reschedule_appointment":
{ Args: { "p_actor"?: string,"p_appointment_id": string,"p_cancelled_by"?: string,"p_hold_minutes": number,"p_new_start": string }; Returns: {
              "arrived_at": string | null,
"block_end": string,
"cancel_reason": string | null,
"cancelled_at": string | null,
"cancelled_by": string | null,
"completed_at": string | null,
"concern": string | null,
"created_at": string,
"created_by": string | null,
"doctor_id": string,
"end_at": string,
"fee_paise": number,
"feedback_requested_at": string | null,
"google_event_id": string | null,
"hold_expires_at": string | null,
"id": string,
"internal_notes": string | null,
"locale": string,
"manage_token_hash": string | null,
"mode": Database["public"]['Enums']["consult_mode"],
"patient_id": string,
"payment_mode": Database["public"]['Enums']["payment_mode"],
"ref": string,
"reminder_24h_sent_at": string | null,
"reminder_2h_sent_at": string | null,
"rescheduled_from": string | null,
"service_id": string,
"source": Database["public"]['Enums']["appointment_source"],
"start_at": string,
"status": Database["public"]['Enums']["appointment_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "appointments"
        isOneToOne: true
        isSetofReturn: false
      } },
"reserve_refund":
{ Args: { "p_amount": number,"p_created_by": string,"p_payment_id": string,"p_reason": string,"p_target_total": number }; Returns: {
              "amount_paise": number,
"created_at": string,
"created_by": string | null,
"id": string,
"notified_at": string | null,
"payment_id": string,
"processed_at": string | null,
"razorpay_refund_id": string | null,
"reason": string | null,
"status": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "refunds"
        isOneToOne: false
        isSetofReturn: true
      } },
"staff_doctor_id":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"staff_role":
{ Args: Record<PropertyKey, never>; Returns: Database["public"]['Enums']["staff_role"]
                           },
"sync_payment_refunds":
{ Args: { "p_payment_id": string }; Returns: {
              "amount_paise": number,
"appointment_id": string | null,
"attempts": number,
"created_at": string,
"created_by": string | null,
"currency": string,
"failure_reason": string | null,
"id": string,
"link_expires_at": string | null,
"method": string | null,
"paid_at": string | null,
"patient_id": string | null,
"payment_link_url": string | null,
"provider": string,
"purpose": string,
"razorpay_order_id": string | null,
"razorpay_payment_id": string | null,
"razorpay_payment_link_id": string | null,
"receipt_sent_at": string | null,
"refunded_paise": number,
"status": Database["public"]['Enums']["payment_status"],
"updated_at": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "payments"
        isOneToOne: false
        isSetofReturn: true
      } }
          }
          Enums: {
            "appointment_source": "online"|"walk_in"|"phone"|"admin","appointment_status": "held"|"confirmed"|"completed"|"no_show"|"cancelled"|"expired","brand_line": "kesh"|"derma"|"both","consult_mode": "in_clinic"|"video","content_status": "draft"|"scheduled"|"published"|"archived","enquiry_status": "new"|"contacted"|"booked"|"closed","notification_channel": "whatsapp"|"email","notification_status": "queued"|"sent"|"delivered"|"read"|"failed"|"skipped","page_type": "condition"|"treatment"|"service","payment_mode": "online"|"at_clinic","payment_status": "created"|"authorized"|"captured"|"failed"|"refunded"|"partially_refunded"|"cancelled","staff_role": "owner"|"doctor"|"reception"|"editor"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "appointment_source": ["online", "walk_in", "phone", "admin"],"appointment_status": ["held", "confirmed", "completed", "no_show", "cancelled", "expired"],"brand_line": ["kesh", "derma", "both"],"consult_mode": ["in_clinic", "video"],"content_status": ["draft", "scheduled", "published", "archived"],"enquiry_status": ["new", "contacted", "booked", "closed"],"notification_channel": ["whatsapp", "email"],"notification_status": ["queued", "sent", "delivered", "read", "failed", "skipped"],"page_type": ["condition", "treatment", "service"],"payment_mode": ["online", "at_clinic"],"payment_status": ["created", "authorized", "captured", "failed", "refunded", "partially_refunded", "cancelled"],"staff_role": ["owner", "doctor", "reception", "editor"]
          }
        }
} as const
