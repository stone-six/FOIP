package engine

import (
	"testing"
)

// ===== Evaluate =====

func TestConditionEngine_Evaluate_SimpleComparison(t *testing.T) {
	engine := NewConditionEngine()

	ctx := map[string]any{
		"amount": int64(500000),
	}
	result, err := engine.Evaluate("amount > 100000", ctx)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !result {
		t.Error("expected true for amount > 100000")
	}
}

func TestConditionEngine_Evaluate_FalseCondition(t *testing.T) {
	engine := NewConditionEngine()

	ctx := map[string]any{
		"amount": int64(50000),
	}
	result, err := engine.Evaluate("amount > 100000", ctx)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result {
		t.Error("expected false for amount 50000 > 100000")
	}
}

func TestConditionEngine_Evaluate_StringComparison(t *testing.T) {
	engine := NewConditionEngine()

	ctx := map[string]any{
		"department": "sales",
	}
	result, err := engine.Evaluate(`department == "sales"`, ctx)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !result {
		t.Error("expected true for department == 'sales'")
	}
}

func TestConditionEngine_Evaluate_RoleInList(t *testing.T) {
	engine := NewConditionEngine()

	ctx := map[string]any{
		"role": "manager",
	}
	result, err := engine.Evaluate(`role in ["manager", "director"]`, ctx)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !result {
		t.Error("expected true for role in list")
	}
}

func TestConditionEngine_Evaluate_RoleNotInList(t *testing.T) {
	engine := NewConditionEngine()

	ctx := map[string]any{
		"role": "intern",
	}
	result, err := engine.Evaluate(`role in ["manager", "director"]`, ctx)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result {
		t.Error("expected false for role not in list")
	}
}

func TestConditionEngine_Evaluate_CustomFields(t *testing.T) {
	engine := NewConditionEngine()

	ctx := map[string]any{
		"custom_fields": map[string]any{
			"priority": "high",
			"region":   "east",
		},
	}
	result, err := engine.Evaluate(`custom_fields.priority == "high"`, ctx)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !result {
		t.Error("expected true for custom_fields.priority == 'high'")
	}
}

func TestConditionEngine_Evaluate_ComplexExpression(t *testing.T) {
	engine := NewConditionEngine()

	ctx := map[string]any{
		"amount":     int64(2000000),
		"department": "sales",
		"role":       "manager",
	}
	result, err := engine.Evaluate(`amount > 1000000 && department == "sales" && role == "manager"`, ctx)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !result {
		t.Error("expected true for complex expression")
	}
}

func TestConditionEngine_Evaluate_InvalidExpression(t *testing.T) {
	engine := NewConditionEngine()

	_, err := engine.Evaluate("invalid +++ expression", map[string]any{})
	if err == nil {
		t.Error("expected error for invalid expression")
	}
}

func TestConditionEngine_Evaluate_RunError(t *testing.T) {
	engine := NewConditionEngine()

	// Expression compiles but fails at runtime — use a field that exists
	// but whose type doesn't support the operation
	// E.g., "name + 1" where name is a string → go-expr returns runtime error
	ctx := map[string]any{
		"name": "hello",
	}
	_, err := engine.Evaluate("name + 1", ctx)
	// This may fail at compile or run depending on go-expr version
	// The key point is we're testing the error path
	if err == nil {
		t.Error("expected error for run-time type mismatch")
	}
}

func TestConditionEngine_Evaluate_NotBool(t *testing.T) {
	engine := NewConditionEngine()

	ctx := map[string]any{
		"amount": int64(100),
	}
	_, err := engine.Evaluate("amount + 1", ctx)
	if err == nil {
		t.Error("expected error for non-bool result")
	}
}

func TestConditionEngine_Evaluate_PrecompileCache(t *testing.T) {
	engine := NewConditionEngine()

	ctx := map[string]any{"amount": int64(100)}
	// First call compiles, second uses cache
	result1, err := engine.Evaluate("amount > 50", ctx)
	if err != nil {
		t.Fatalf("unexpected error on first call: %v", err)
	}
	if !result1 {
		t.Error("expected true on first call")
	}

	result2, err := engine.Evaluate("amount > 50", ctx)
	if err != nil {
		t.Fatalf("unexpected error on cached call: %v", err)
	}
	if !result2 {
		t.Error("expected true on cached call")
	}

	// Verify cache exists
	if _, ok := engine.preCompiled["amount > 50"]; !ok {
		t.Error("expected expression to be cached")
	}
}

// ===== EvaluateInt =====

func TestConditionEngine_EvaluateInt(t *testing.T) {
	engine := NewConditionEngine()

	ctx := map[string]any{
		"amount": int64(500),
	}
	// go-expr returns float64 for arithmetic, but EvaluateInt expects int
	// Use integer-only expression: amount - 200
	result, err := engine.EvaluateInt("amount - 200", ctx)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result != 300 {
		t.Errorf("expected 300, got %d", result)
	}
}

func TestConditionEngine_EvaluateInt_NotInt(t *testing.T) {
	engine := NewConditionEngine()

	ctx := map[string]any{
		"name": "test",
	}
	_, err := engine.EvaluateInt("name", ctx)
	if err == nil {
		t.Error("expected error for non-int result")
	}
}

func TestConditionEngine_EvaluateInt_InvalidExpression(t *testing.T) {
	engine := NewConditionEngine()

	_, err := engine.EvaluateInt("invalid ~~~ syntax", map[string]any{})
	if err == nil {
		t.Error("expected error for invalid expression")
	}
}

func TestConditionEngine_EvaluateInt_RunError(t *testing.T) {
	engine := NewConditionEngine()

	// Expression compiles but fails at runtime — use a field that exists
	// but whose type doesn't support the operation
	ctx := map[string]any{
		"name": "hello",
	}
	_, err := engine.EvaluateInt("name + 1", ctx)
	if err == nil {
		t.Error("expected error for run-time type mismatch")
	}
}

func TestConditionEngine_EvaluateInt_PrecompileCache(t *testing.T) {
	engine := NewConditionEngine()

	ctx := map[string]any{"amount": int64(100)}
	// First call compiles, second uses cache
	result1, err := engine.EvaluateInt("amount - 50", ctx)
	if err != nil {
		t.Fatalf("unexpected error on first call: %v", err)
	}
	if result1 != 50 {
		t.Errorf("expected 50, got %d", result1)
	}

	result2, err := engine.EvaluateInt("amount - 50", ctx)
	if err != nil {
		t.Fatalf("unexpected error on cached call: %v", err)
	}
	if result2 != 50 {
		t.Errorf("expected 50 on cached call, got %d", result2)
	}

	// Verify cache exists
	if _, ok := engine.preCompiled["amount - 50"]; !ok {
		t.Error("expected expression to be cached")
	}
}

// ===== BuildDefaultContext =====

func TestBuildDefaultContext(t *testing.T) {
	custom := map[string]any{"priority": "high"}
	ctx := BuildDefaultContext(100000, "sales", "manager", "project", custom)

	if ctx["amount"] != int64(100000) {
		t.Errorf("expected amount 100000, got %v", ctx["amount"])
	}
	if ctx["department"] != "sales" {
		t.Errorf("expected department 'sales', got %v", ctx["department"])
	}
	if ctx["role"] != "manager" {
		t.Errorf("expected role 'manager', got %v", ctx["role"])
	}
	if ctx["biz_type"] != "project" {
		t.Errorf("expected biz_type 'project', got %v", ctx["biz_type"])
	}
	if cf, ok := ctx["custom_fields"].(map[string]any); !ok || cf["priority"] != "high" {
		t.Errorf("expected custom_fields with priority='high', got %v", ctx["custom_fields"])
	}
}

func TestBuildDefaultContext_NilCustomFields(t *testing.T) {
	ctx := BuildDefaultContext(0, "", "", "", nil)
	// nil map in Go becomes empty map when passed as map[string]any value
	if cf, ok := ctx["custom_fields"].(map[string]any); !ok || len(cf) != 0 {
		t.Errorf("expected empty map for custom_fields, got %v", ctx["custom_fields"])
	}
}

// ===== ClearCache =====

func TestConditionEngine_ClearCache(t *testing.T) {
	engine := NewConditionEngine()

	// Populate cache
	ctx := map[string]any{"amount": int64(100)}
	_, err := engine.Evaluate("amount > 50", ctx)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if len(engine.preCompiled) != 1 {
		t.Errorf("expected 1 cached expression, got %d", len(engine.preCompiled))
	}

	engine.ClearCache()

	if len(engine.preCompiled) != 0 {
		t.Errorf("expected 0 cached after clear, got %d", len(engine.preCompiled))
	}
}
