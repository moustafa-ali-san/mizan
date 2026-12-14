
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "app": {
          Tables: {
            "activity_log": {
                  Row: {
                    "action": string,"entity": string,"entity_id": string | null,"id": number,"occurred_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"entity": string,"entity_id"?: string | null,"id"?: never,"occurred_at"?: string,"user_id": string
                  }
                  Update: {
                    "action"?: string,"entity"?: string,"entity_id"?: string | null,"id"?: never,"occurred_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"audit_findings": {
                  Row: {
                    "baseline_minor": number | null,"category_id": string | null,"created_at": string,"currency": string,"detail": NonNullable<Json>,"detector_version": string,"id": string,"key": string,"kind": Database["app"]['Enums']["finding_kind"],"snooze_until": string | null,"status": Database["app"]['Enums']["finding_status"],"target_minor": number | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "baseline_minor"?: number | null,"category_id"?: string | null,"created_at"?: string,"currency": string,"detail"?: NonNullable<Json>,"detector_version": string,"id"?: string,"key": string,"kind": Database["app"]['Enums']["finding_kind"],"snooze_until"?: string | null,"status"?: Database["app"]['Enums']["finding_status"],"target_minor"?: number | null,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "baseline_minor"?: number | null,"category_id"?: string | null,"created_at"?: string,"currency"?: string,"detail"?: NonNullable<Json>,"detector_version"?: string,"id"?: string,"key"?: string,"kind"?: Database["app"]['Enums']["finding_kind"],"snooze_until"?: string | null,"status"?: Database["app"]['Enums']["finding_status"],"target_minor"?: number | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_findings_category_id_user_id_fkey"
      columns: ["category_id","user_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "audit_findings_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    }
                  ]
                },"categories": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"id": string,"kind": Database["app"]['Enums']["category_kind"],"name": string,"sort_order": number,"system_code": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"id"?: string,"kind": Database["app"]['Enums']["category_kind"],"name": string,"sort_order"?: number,"system_code"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"id"?: string,"kind"?: Database["app"]['Enums']["category_kind"],"name"?: string,"sort_order"?: number,"system_code"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "categories_system_code_fkey"
      columns: ["system_code"]
isOneToOne: false
      referencedRelation: "system_categories"
      referencedColumns: ["code"]
    }
                  ]
                },"currencies": {
                  Row: {
                    "code": string,"is_active": boolean,"minor_unit": number,"name_ar": string,"name_en": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"is_active"?: boolean,"minor_unit": number,"name_ar": string,"name_en": string
                  }
                  Update: {
                    "code"?: string,"is_active"?: boolean,"minor_unit"?: number,"name_ar"?: string,"name_en"?: string
                  }
                  Relationships: [
                    
                  ]
                },"debt_plans": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"currency": string,"formula_version": string,"hybrid_threshold_minor": number | null,"id": string,"input_snapshot": NonNullable<Json>,"monthly_budget_minor": number,"name": string,"strategy": Database["app"]['Enums']["debt_strategy"],"summary": NonNullable<Json>,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"currency": string,"formula_version": string,"hybrid_threshold_minor"?: number | null,"id"?: string,"input_snapshot": NonNullable<Json>,"monthly_budget_minor": number,"name": string,"strategy": Database["app"]['Enums']["debt_strategy"],"summary": NonNullable<Json>,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"currency"?: string,"formula_version"?: string,"hybrid_threshold_minor"?: number | null,"id"?: string,"input_snapshot"?: NonNullable<Json>,"monthly_budget_minor"?: number,"name"?: string,"strategy"?: Database["app"]['Enums']["debt_strategy"],"summary"?: NonNullable<Json>,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "debt_plans_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    }
                  ]
                },"debts": {
                  Row: {
                    "archived_at": string | null,"as_of": string,"balance_minor": number,"created_at": string,"currency": string,"due_day": number,"flat_principal_minor": number | null,"flat_remaining": number | null,"flat_term_months": number | null,"id": string,"kind": Database["app"]['Enums']["debt_kind"],"linked_account_id": string | null,"min_assumed": boolean,"min_fixed_minor": number | null,"min_floor_minor": number | null,"min_kind": Database["app"]['Enums']["min_payment_kind"],"min_percent": number | null,"monthly_fee_minor": number,"name": string,"promo_rate_percent": number | null,"promo_until": string | null,"rate_percent": number | null,"rate_type": Database["app"]['Enums']["debt_rate_type"],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"as_of": string,"balance_minor": number,"created_at"?: string,"currency": string,"due_day": number,"flat_principal_minor"?: number | null,"flat_remaining"?: number | null,"flat_term_months"?: number | null,"id"?: string,"kind": Database["app"]['Enums']["debt_kind"],"linked_account_id"?: string | null,"min_assumed"?: boolean,"min_fixed_minor"?: number | null,"min_floor_minor"?: number | null,"min_kind": Database["app"]['Enums']["min_payment_kind"],"min_percent"?: number | null,"monthly_fee_minor"?: number,"name": string,"promo_rate_percent"?: number | null,"promo_until"?: string | null,"rate_percent"?: number | null,"rate_type": Database["app"]['Enums']["debt_rate_type"],"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"as_of"?: string,"balance_minor"?: number,"created_at"?: string,"currency"?: string,"due_day"?: number,"flat_principal_minor"?: number | null,"flat_remaining"?: number | null,"flat_term_months"?: number | null,"id"?: string,"kind"?: Database["app"]['Enums']["debt_kind"],"linked_account_id"?: string | null,"min_assumed"?: boolean,"min_fixed_minor"?: number | null,"min_floor_minor"?: number | null,"min_kind"?: Database["app"]['Enums']["min_payment_kind"],"min_percent"?: number | null,"monthly_fee_minor"?: number,"name"?: string,"promo_rate_percent"?: number | null,"promo_until"?: string | null,"rate_percent"?: number | null,"rate_type"?: Database["app"]['Enums']["debt_rate_type"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "debts_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "debts_linked_account_id_user_id_currency_fkey"
      columns: ["linked_account_id","user_id","currency"]
isOneToOne: false
      referencedRelation: "financial_accounts"
      referencedColumns: ["id","user_id","currency"]
    },{
      foreignKeyName: "debts_linked_account_id_user_id_currency_fkey"
      columns: ["linked_account_id","user_id","currency"]
isOneToOne: false
      referencedRelation: "v_account_balances"
      referencedColumns: ["account_id","user_id","currency"]
    }
                  ]
                },"financial_accounts": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"currency": string,"id": string,"kind": Database["app"]['Enums']["account_kind"],"name": string,"opening_balance_minor": number,"opening_date": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"currency": string,"id"?: string,"kind": Database["app"]['Enums']["account_kind"],"name": string,"opening_balance_minor"?: number,"opening_date": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"currency"?: string,"id"?: string,"kind"?: Database["app"]['Enums']["account_kind"],"name"?: string,"opening_balance_minor"?: number,"opening_date"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "financial_accounts_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    }
                  ]
                },"import_batches": {
                  Row: {
                    "account_id": string,"created_at": string,"file_name": string,"id": string,"imported_count": number,"row_count": number,"undone_at": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"created_at"?: string,"file_name": string,"id"?: string,"imported_count": number,"row_count": number,"undone_at"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "account_id"?: string,"created_at"?: string,"file_name"?: string,"id"?: string,"imported_count"?: number,"row_count"?: number,"undone_at"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "import_batches_account_id_user_id_fkey"
      columns: ["account_id","user_id"]
isOneToOne: false
      referencedRelation: "financial_accounts"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "import_batches_account_id_user_id_fkey"
      columns: ["account_id","user_id"]
isOneToOne: false
      referencedRelation: "v_account_balances"
      referencedColumns: ["account_id","user_id"]
    }
                  ]
                },"import_mappings": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"id": string,"mapping": NonNullable<Json>,"name": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"id"?: string,"mapping": NonNullable<Json>,"name": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"id"?: string,"mapping"?: NonNullable<Json>,"name"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"display_name": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"reduction_plan_items": {
                  Row: {
                    "created_at": string,"finding_id": string,"id": string,"plan_id": string,"target_minor": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"finding_id": string,"id"?: string,"plan_id": string,"target_minor": number,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"finding_id"?: string,"id"?: string,"plan_id"?: string,"target_minor"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reduction_plan_items_finding_id_user_id_fkey"
      columns: ["finding_id","user_id"]
isOneToOne: false
      referencedRelation: "audit_findings"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "reduction_plan_items_plan_id_user_id_fkey"
      columns: ["plan_id","user_id"]
isOneToOne: false
      referencedRelation: "reduction_plans"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"reduction_plans": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"id": string,"start_date": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"id"?: string,"start_date": string,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"id"?: string,"start_date"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"system_categories": {
                  Row: {
                    "code": string,"kind": Database["app"]['Enums']["category_kind"],"name_ar": string,"name_en": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"kind": Database["app"]['Enums']["category_kind"],"name_ar": string,"name_en": string,"sort_order": number
                  }
                  Update: {
                    "code"?: string,"kind"?: Database["app"]['Enums']["category_kind"],"name_ar"?: string,"name_en"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"transactions": {
                  Row: {
                    "account_id": string,"amount_minor": number,"archived_at": string | null,"category_id": string | null,"created_at": string,"currency": string,"debt_id": string | null,"id": string,"import_batch_id": string | null,"kind": Database["app"]['Enums']["transaction_kind"],"note": string | null,"occurred_on": string,"payee": string | null,"status": Database["app"]['Enums']["value_state"],"transfer_id": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id": string,"amount_minor": number,"archived_at"?: string | null,"category_id"?: string | null,"created_at"?: string,"currency": string,"debt_id"?: string | null,"id"?: string,"import_batch_id"?: string | null,"kind": Database["app"]['Enums']["transaction_kind"],"note"?: string | null,"occurred_on": string,"payee"?: string | null,"status"?: Database["app"]['Enums']["value_state"],"transfer_id"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "account_id"?: string,"amount_minor"?: number,"archived_at"?: string | null,"category_id"?: string | null,"created_at"?: string,"currency"?: string,"debt_id"?: string | null,"id"?: string,"import_batch_id"?: string | null,"kind"?: Database["app"]['Enums']["transaction_kind"],"note"?: string | null,"occurred_on"?: string,"payee"?: string | null,"status"?: Database["app"]['Enums']["value_state"],"transfer_id"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "transactions_account_id_user_id_currency_fkey"
      columns: ["account_id","user_id","currency"]
isOneToOne: false
      referencedRelation: "financial_accounts"
      referencedColumns: ["id","user_id","currency"]
    },{
      foreignKeyName: "transactions_account_id_user_id_currency_fkey"
      columns: ["account_id","user_id","currency"]
isOneToOne: false
      referencedRelation: "v_account_balances"
      referencedColumns: ["account_id","user_id","currency"]
    },{
      foreignKeyName: "transactions_category_id_user_id_fkey"
      columns: ["category_id","user_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "transactions_debt_fk"
      columns: ["debt_id","user_id","currency"]
isOneToOne: false
      referencedRelation: "debts"
      referencedColumns: ["id","user_id","currency"]
    },{
      foreignKeyName: "transactions_import_fk"
      columns: ["import_batch_id","user_id"]
isOneToOne: false
      referencedRelation: "import_batches"
      referencedColumns: ["id","user_id"]
    },{
      foreignKeyName: "transactions_transfer_id_user_id_fkey"
      columns: ["transfer_id","user_id"]
isOneToOne: false
      referencedRelation: "transfers"
      referencedColumns: ["id","user_id"]
    }
                  ]
                },"transfers": {
                  Row: {
                    "created_at": string,"id": string,"kind": Database["app"]['Enums']["transfer_kind"],"rate": number | null,"rate_source": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind": Database["app"]['Enums']["transfer_kind"],"rate"?: number | null,"rate_source"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: Database["app"]['Enums']["transfer_kind"],"rate"?: number | null,"rate_source"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"user_preferences": {
                  Row: {
                    "created_at": string,"default_currency": string,"digit_style": Database["app"]['Enums']["digit_style"],"locale": Database["app"]['Enums']["locale"],"month_start_day": number,"onboarding_completed_at": string | null,"theme": Database["app"]['Enums']["theme_preference"],"timezone": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"default_currency"?: string,"digit_style"?: Database["app"]['Enums']["digit_style"],"locale"?: Database["app"]['Enums']["locale"],"month_start_day"?: number,"onboarding_completed_at"?: string | null,"theme"?: Database["app"]['Enums']["theme_preference"],"timezone"?: string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"default_currency"?: string,"digit_style"?: Database["app"]['Enums']["digit_style"],"locale"?: Database["app"]['Enums']["locale"],"month_start_day"?: number,"onboarding_completed_at"?: string | null,"theme"?: Database["app"]['Enums']["theme_preference"],"timezone"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "user_preferences_default_currency_fkey"
      columns: ["default_currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    }
                  ]
                }
          }
          Views: {
            "v_account_balances": {
                  Row: {
                    "account_id": string,"actual_balance_minor": string | null,"archived_at": string | null,"currency": string,"kind": Database["app"]['Enums']["account_kind"],"name": string,"opening_balance_minor": number,"opening_date": string,"planned_net_minor": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "financial_accounts_currency_fkey"
      columns: ["currency"]
isOneToOne: false
      referencedRelation: "currencies"
      referencedColumns: ["code"]
    }
                  ]
                }
          }
          Functions: {
            "check_transfer_legs":
{ Args: { "p_transfer_id": string }; Returns: undefined
                           },
"create_transfer":
{ Args: { "p_from_account": string,"p_in_amount_minor": number,"p_note"?: string,"p_occurred_on": string,"p_out_amount_minor": number,"p_rate"?: number,"p_rate_source"?: string,"p_status": Database["app"]['Enums']["value_state"],"p_to_account": string }; Returns: string
                           },
"is_valid_timezone":
{ Args: { "tz": string }; Returns: boolean
                           },
"record_debt_payment":
{ Args: { "p_account": string,"p_amount_minor": number,"p_debt": string,"p_new_balance_minor": number,"p_note"?: string,"p_occurred_on": string }; Returns: string
                           },
"rls_gaps":
{ Args: Record<PropertyKey, never>; Returns: {
              "problem": string,"table_name": string
            }[]
                           },
"seed_user_categories":
{ Args: { "p_user_id": string }; Returns: undefined
                           },
"set_transfer_archived":
{ Args: { "p_archived": boolean,"p_transfer_id": string }; Returns: undefined
                           },
"undo_import":
{ Args: { "p_batch_id": string }; Returns: undefined
                           },
"update_transfer":
{ Args: { "p_in_amount_minor": number,"p_note"?: string,"p_occurred_on": string,"p_out_amount_minor": number,"p_rate"?: number,"p_rate_source"?: string,"p_status": Database["app"]['Enums']["value_state"],"p_transfer_id": string }; Returns: undefined
                           }
          }
          Enums: {
            "account_kind": "cash"|"bank"|"wallet"|"savings"|"credit_card"|"other","category_kind": "income"|"expense","debt_kind": "loan"|"credit_card"|"instalment"|"personal"|"other","debt_rate_type": "apr_monthly"|"monthly"|"ear"|"flat"|"zero"|"daily"|"average_daily"|"variable"|"balloon"|"unknown","debt_strategy": "snowball"|"avalanche"|"hybrid","digit_style": "western"|"arabic_indic","finding_kind": "recurring"|"duplicate"|"category_rise"|"bank_fees","finding_status": "open"|"accepted"|"dismissed"|"snoozed","locale": "ar"|"en","min_payment_kind": "fixed"|"percent"|"unknown","theme_preference": "system"|"light"|"dark","transaction_kind": "income"|"expense"|"refund"|"transfer_out"|"transfer_in","transfer_kind": "same_currency"|"exchange","value_state": "actual"|"planned"|"forecast"|"scenario"|"estimate"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "app">]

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
  "app": {
          Enums: {
            "account_kind": ["cash", "bank", "wallet", "savings", "credit_card", "other"],"category_kind": ["income", "expense"],"debt_kind": ["loan", "credit_card", "instalment", "personal", "other"],"debt_rate_type": ["apr_monthly", "monthly", "ear", "flat", "zero", "daily", "average_daily", "variable", "balloon", "unknown"],"debt_strategy": ["snowball", "avalanche", "hybrid"],"digit_style": ["western", "arabic_indic"],"finding_kind": ["recurring", "duplicate", "category_rise", "bank_fees"],"finding_status": ["open", "accepted", "dismissed", "snoozed"],"locale": ["ar", "en"],"min_payment_kind": ["fixed", "percent", "unknown"],"theme_preference": ["system", "light", "dark"],"transaction_kind": ["income", "expense", "refund", "transfer_out", "transfer_in"],"transfer_kind": ["same_currency", "exchange"],"value_state": ["actual", "planned", "forecast", "scenario", "estimate"]
          }
        }
} as const
