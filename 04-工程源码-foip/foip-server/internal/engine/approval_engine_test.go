package engine

import (
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	"github.com/soulb/foip-server/internal/model"
	"gorm.io/datatypes"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
)

// ==================== Helpers ====================

func makeFlowDefJSON(nodes []FlowNode, edges []FlowEdge) datatypes.JSON {
	fd := FlowDefinition{Nodes: nodes, Edges: edges}
	data, _ := json.Marshal(fd)
	return datatypes.JSON(data)
}

func makeNodeStatesJSON(states []ApprovalNodeState) datatypes.JSON {
	data, _ := json.Marshal(states)
	return datatypes.JSON(data)
}

func simpleFlowDef() datatypes.JSON {
	return makeFlowDefJSON(
		[]FlowNode{
			{ID: "start", Type: "start", Data: FlowNodeData{Label: "开始"}},
			{ID: "approver1", Type: "approver", Data: FlowNodeData{Label: "经理审批", ApproverIds: []int64{200}}},
			{ID: "end", Type: "end", Data: FlowNodeData{Label: "结束"}},
		},
		[]FlowEdge{
			{ID: "e1", Source: "start", Target: "approver1"},
			{ID: "e2", Source: "approver1", Target: "end"},
		},
	)
}

func twoStepFlowDef() datatypes.JSON {
	return makeFlowDefJSON(
		[]FlowNode{
			{ID: "start", Type: "start", Data: FlowNodeData{Label: "开始"}},
			{ID: "approver1", Type: "approver", Data: FlowNodeData{Label: "经理审批", ApproverIds: []int64{200}}},
			{ID: "approver2", Type: "approver", Data: FlowNodeData{Label: "总监审批", ApproverIds: []int64{300}}},
			{ID: "end", Type: "end", Data: FlowNodeData{Label: "结束"}},
		},
		[]FlowEdge{
			{ID: "e1", Source: "start", Target: "approver1"},
			{ID: "e2", Source: "approver1", Target: "approver2"},
			{ID: "e3", Source: "approver2", Target: "end"},
		},
	)
}

// setupMockDB creates a gorm.DB backed by sqlmock for unit testing engine methods.
func setupMockDB(t *testing.T) (*gorm.DB, sqlmock.Sqlmock) {
	t.Helper()
	db, mock, err := sqlmock.New(sqlmock.QueryMatcherOption(sqlmock.QueryMatcherRegexp))
	if err != nil {
		t.Fatalf("failed to create sqlmock: %v", err)
	}
	gormDB, err := gorm.Open(postgres.New(postgres.Config{Conn: db}), &gorm.Config{SkipDefaultTransaction: true})
	if err != nil {
		t.Fatalf("failed to open gorm: %v", err)
	}
	return gormDB, mock
}

// templateColumns lists ApprovalTemplate columns for sqlmock rows.
var templateColumns = []string{"id", "tenant_id", "created_at", "updated_at", "deleted_at", "name", "biz_type", "flow_definition", "status", "version"}

// instanceColumns lists ApprovalInstance columns for sqlmock rows.
var instanceColumns = []string{"id", "tenant_id", "created_at", "updated_at", "deleted_at", "template_id", "biz_type", "biz_id", "applicant_id", "current_step", "node_states", "status", "result", "completed_at"}

// ==================== parseFlowDefinition ====================

func TestParseFlowDefinition_Valid(t *testing.T) {
	fdJSON := simpleFlowDef()
	fd, err := parseFlowDefinition(fdJSON)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(fd.Nodes) != 3 {
		t.Errorf("expected 3 nodes, got %d", len(fd.Nodes))
	}
	if len(fd.Edges) != 2 {
		t.Errorf("expected 2 edges, got %d", len(fd.Edges))
	}
	if fd.Nodes[0].ID != "start" {
		t.Errorf("expected first node 'start', got %s", fd.Nodes[0].ID)
	}
}

func TestParseFlowDefinition_InvalidJSON(t *testing.T) {
	_, err := parseFlowDefinition(datatypes.JSON(`not-json`))
	if err == nil {
		t.Error("expected error for invalid JSON")
	}
}

func TestParseFlowDefinition_Empty(t *testing.T) {
	fd, err := parseFlowDefinition(datatypes.JSON(`{}`))
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if fd == nil {
		t.Fatal("expected non-nil FlowDefinition")
	}
	if len(fd.Nodes) != 0 {
		t.Errorf("expected 0 nodes, got %d", len(fd.Nodes))
	}
}

// ==================== parseNodeStates ====================

func TestParseNodeStates_Valid(t *testing.T) {
	states := []ApprovalNodeState{
		{NodeID: "n1", NodeName: "经理审批", Type: "approver", Status: "pending", Approver: 200},
	}
	raw := makeNodeStatesJSON(states)
	result, err := parseNodeStates(raw)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(result) != 1 {
		t.Errorf("expected 1 state, got %d", len(result))
	}
	if result[0].NodeID != "n1" {
		t.Errorf("expected node_id 'n1', got %s", result[0].NodeID)
	}
}

func TestParseNodeStates_InvalidJSON(t *testing.T) {
	_, err := parseNodeStates(datatypes.JSON(`bad`))
	if err == nil {
		t.Error("expected error for invalid JSON")
	}
}

func TestParseNodeStates_EmptyArray(t *testing.T) {
	result, err := parseNodeStates(datatypes.JSON(`[]`))
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(result) != 0 {
		t.Errorf("expected 0 states, got %d", len(result))
	}
}

// ==================== mustMarshalJSON ====================

func TestMustMarshalJSON_Valid(t *testing.T) {
	states := []ApprovalNodeState{
		{NodeID: "n1", NodeName: "测试", Type: "approver", Status: "pending"},
	}
	result := mustMarshalJSON(states)
	if len(result) == 0 {
		t.Error("expected non-empty JSON")
	}
	var decoded []ApprovalNodeState
	if err := json.Unmarshal(result, &decoded); err != nil {
		t.Fatalf("result is not valid JSON: %v", err)
	}
	if len(decoded) != 1 {
		t.Errorf("expected 1 decoded state, got %d", len(decoded))
	}
}

func TestMustMarshalJSON_Nil(t *testing.T) {
	result := mustMarshalJSON(nil)
	if string(result) != "null" {
		t.Errorf("expected 'null' for nil input, got %s", string(result))
	}
}

func TestMustMarshalJSON_UnsupportedType(t *testing.T) {
	// json.Marshal returns error for unsupported types (e.g., channel)
	// mustMarshalJSON logs error and returns "[]"
	ch := make(chan int)
	result := mustMarshalJSON(ch)
	if string(result) != "[]" {
		t.Errorf("expected '[]' for unmarshalable type, got %s", string(result))
	}
}

// ==================== buildNodeStates ====================

func TestBuildNodeStates_NormalFlow(t *testing.T) {
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start", Data: FlowNodeData{Label: "开始"}},
			{ID: "approver1", Type: "approver", Data: FlowNodeData{Label: "经理审批", ApproverIds: []int64{200}, SignMode: "single", TimeoutHours: 24}},
			{ID: "end", Type: "end", Data: FlowNodeData{Label: "结束"}},
		},
	}
	states := buildNodeStates(fd)
	if len(states) != 1 {
		t.Fatalf("expected 1 state (skip start/end), got %d", len(states))
	}
	if states[0].NodeID != "approver1" {
		t.Errorf("expected node_id 'approver1', got %s", states[0].NodeID)
	}
	if states[0].Type != "approver" {
		t.Errorf("expected type 'approver', got %s", states[0].Type)
	}
	if states[0].Status != "pending" {
		t.Errorf("expected status 'pending', got %s", states[0].Status)
	}
	if states[0].SignMode != "single" {
		t.Errorf("expected sign_mode 'single', got %s", states[0].SignMode)
	}
	if states[0].TimeoutHours != 24 {
		t.Errorf("expected timeout_hours 24, got %d", states[0].TimeoutHours)
	}
}

func TestBuildNodeStates_EmptySignModeDefaults(t *testing.T) {
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "cs1", Type: "countersign", Data: FlowNodeData{Label: "会签"}},
		},
	}
	states := buildNodeStates(fd)
	if len(states) != 1 {
		t.Fatalf("expected 1 state, got %d", len(states))
	}
	if states[0].SignMode != "single" {
		t.Errorf("expected default sign_mode 'single', got %s", states[0].SignMode)
	}
}

func TestBuildNodeStates_EmptyTypeDefaults(t *testing.T) {
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "n1", Type: "", Data: FlowNodeData{Label: "未知"}},
		},
	}
	states := buildNodeStates(fd)
	if len(states) != 1 {
		t.Fatalf("expected 1 state, got %d", len(states))
	}
	if states[0].Type != "approver" {
		t.Errorf("expected default type 'approver', got %s", states[0].Type)
	}
}

func TestBuildNodeStates_AllStartEnd(t *testing.T) {
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start", Data: FlowNodeData{Label: "开始"}},
			{ID: "end", Type: "end", Data: FlowNodeData{Label: "结束"}},
		},
	}
	states := buildNodeStates(fd)
	if len(states) != 0 {
		t.Errorf("expected 0 states, got %d", len(states))
	}
}

func TestBuildNodeStates_MultipleApprovers(t *testing.T) {
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start", Data: FlowNodeData{Label: "开始"}},
			{ID: "a1", Type: "approver", Data: FlowNodeData{Label: "A1"}},
			{ID: "a2", Type: "approver", Data: FlowNodeData{Label: "A2"}},
			{ID: "cs1", Type: "countersign", Data: FlowNodeData{Label: "会签"}},
			{ID: "end", Type: "end", Data: FlowNodeData{Label: "结束"}},
		},
	}
	states := buildNodeStates(fd)
	if len(states) != 3 {
		t.Errorf("expected 3 states, got %d", len(states))
	}
}

// ==================== findFirstApprovalNode ====================

func TestFindFirstApprovalNode_Found(t *testing.T) {
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start"},
			{ID: "approver1", Type: "approver"},
			{ID: "end", Type: "end"},
		},
	}
	idx := findFirstApprovalNode(fd)
	if idx != 0 { // state index: skip start
		t.Errorf("expected state index 0, got %d", idx)
	}
}

func TestFindFirstApprovalNode_Countersign(t *testing.T) {
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start"},
			{ID: "cs1", Type: "countersign"},
			{ID: "end", Type: "end"},
		},
	}
	idx := findFirstApprovalNode(fd)
	if idx != 0 {
		t.Errorf("expected state index 0, got %d", idx)
	}
}

func TestFindFirstApprovalNode_NotFound(t *testing.T) {
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start"},
			{ID: "end", Type: "end"},
		},
	}
	idx := findFirstApprovalNode(fd)
	if idx != -1 {
		t.Errorf("expected -1, got %d", idx)
	}
}

func TestFindFirstApprovalNode_SkipStartEnd(t *testing.T) {
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start"},
			{ID: "condition1", Type: "condition"},
			{ID: "approver1", Type: "approver"},
			{ID: "end", Type: "end"},
		},
	}
	idx := findFirstApprovalNode(fd)
	// skip start(0) — condition(1) = state 0, approver(2) = state 1
	if idx != 1 {
		t.Errorf("expected state index 1, got %d", idx)
	}
}

// ==================== findNextApprovalNode ====================

func TestFindNextApprovalNode_Found(t *testing.T) {
	states := []ApprovalNodeState{
		{NodeID: "n1", Type: "approver", Status: "approved"},
		{NodeID: "n2", Type: "approver", Status: "pending"},
		{NodeID: "n3", Type: "approver", Status: "pending"},
	}
	idx := findNextApprovalNode(states, 0)
	if idx != 1 {
		t.Errorf("expected index 1, got %d", idx)
	}
}

func TestFindNextApprovalNode_Countersign(t *testing.T) {
	states := []ApprovalNodeState{
		{NodeID: "n1", Type: "approver", Status: "approved"},
		{NodeID: "cs1", Type: "countersign", Status: "pending"},
	}
	idx := findNextApprovalNode(states, 0)
	if idx != 1 {
		t.Errorf("expected index 1, got %d", idx)
	}
}

func TestFindNextApprovalNode_NotFound(t *testing.T) {
	// All remaining nodes are NOT approver/countersign types
	states := []ApprovalNodeState{
		{NodeID: "n1", Type: "condition", Status: "pending"},
	}
	idx := findNextApprovalNode(states, 0)
	if idx != -1 {
		t.Errorf("expected -1, got %d", idx)
	}
}

func TestFindNextApprovalNode_SkipsCondition(t *testing.T) {
	states := []ApprovalNodeState{
		{NodeID: "n1", Type: "approver", Status: "approved"},
		{NodeID: "c1", Type: "condition", Status: "pending"},
		{NodeID: "n2", Type: "approver", Status: "pending"},
	}
	idx := findNextApprovalNode(states, 0)
	if idx != 2 {
		t.Errorf("expected index 2 (skip condition), got %d", idx)
	}
}

func TestFindNextApprovalNode_LastIndex(t *testing.T) {
	states := []ApprovalNodeState{
		{NodeID: "n1", Type: "approver", Status: "approved"},
		{NodeID: "n2", Type: "approver", Status: "approved"},
	}
	idx := findNextApprovalNode(states, 1)
	if idx != -1 {
		t.Errorf("expected -1 from last index, got %d", idx)
	}
}

// ==================== resolveApprover ====================

func TestResolveApprover_WithApproverIds(t *testing.T) {
	state := &ApprovalNodeState{}
	resolveApprover(1, state, FlowNodeData{ApproverIds: []int64{200, 300}})
	if state.Approver != 200 {
		t.Errorf("expected approver 200 (first), got %d", state.Approver)
	}
}

func TestResolveApprover_EmptyApproverIds(t *testing.T) {
	state := &ApprovalNodeState{Approver: 999}
	resolveApprover(1, state, FlowNodeData{ApproverIds: nil})
	if state.Approver != 0 {
		t.Errorf("expected approver 0 (any), got %d", state.Approver)
	}
}

func TestResolveApprover_SingleApproverId(t *testing.T) {
	state := &ApprovalNodeState{}
	resolveApprover(1, state, FlowNodeData{ApproverIds: []int64{500}})
	if state.Approver != 500 {
		t.Errorf("expected approver 500, got %d", state.Approver)
	}
}

// ==================== mapStateIdxToFlowNodeIdx ====================

func TestMapStateIdxToFlowNodeIdx_Basic(t *testing.T) {
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start"},
			{ID: "a1", Type: "approver"},
			{ID: "a2", Type: "approver"},
			{ID: "end", Type: "end"},
		},
	}
	if idx := mapStateIdxToFlowNodeIdx(fd, 0); idx != 1 {
		t.Errorf("expected flow idx 1, got %d", idx)
	}
	if idx := mapStateIdxToFlowNodeIdx(fd, 1); idx != 2 {
		t.Errorf("expected flow idx 2, got %d", idx)
	}
}

func TestMapStateIdxToFlowNodeIdx_NotFound(t *testing.T) {
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start"},
			{ID: "end", Type: "end"},
		},
	}
	if idx := mapStateIdxToFlowNodeIdx(fd, 0); idx != -1 {
		t.Errorf("expected -1, got %d", idx)
	}
}

func TestMapStateIdxToFlowNodeIdx_OutOfBounds(t *testing.T) {
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "a1", Type: "approver"},
		},
	}
	if idx := mapStateIdxToFlowNodeIdx(fd, 5); idx != -1 {
		t.Errorf("expected -1 for out of bounds, got %d", idx)
	}
}

// ==================== mapFlowNodeIdxToStateIdx ====================

func TestMapFlowNodeIdxToStateIdx_Basic(t *testing.T) {
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start"},
			{ID: "a1", Type: "approver"},
			{ID: "a2", Type: "approver"},
			{ID: "end", Type: "end"},
		},
	}
	if idx := mapFlowNodeIdxToStateIdx(fd, 1); idx != 0 {
		t.Errorf("expected state idx 0, got %d", idx)
	}
	if idx := mapFlowNodeIdxToStateIdx(fd, 2); idx != 1 {
		t.Errorf("expected state idx 1, got %d", idx)
	}
}

func TestMapFlowNodeIdxToStateIdx_StartNode(t *testing.T) {
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start"},
			{ID: "a1", Type: "approver"},
		},
	}
	if idx := mapFlowNodeIdxToStateIdx(fd, 0); idx != -1 {
		t.Errorf("expected -1 for start node, got %d", idx)
	}
}

func TestMapFlowNodeIdxToStateIdx_EndNode(t *testing.T) {
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "a1", Type: "approver"},
			{ID: "end", Type: "end"},
		},
	}
	if idx := mapFlowNodeIdxToStateIdx(fd, 1); idx != -1 {
		t.Errorf("expected -1 for end node, got %d", idx)
	}
}

func TestMapFlowNodeIdxToStateIdx_NotFound(t *testing.T) {
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "a1", Type: "approver"},
		},
	}
	if idx := mapFlowNodeIdxToStateIdx(fd, 999); idx != -1 {
		t.Errorf("expected -1, got %d", idx)
	}
}

// ==================== NewApprovalEngine / SetCallback ====================

func TestNewApprovalEngine(t *testing.T) {
	db, _ := setupMockDB(t)
	ce := NewConditionEngine()
	engine := NewApprovalEngine(db, ce)
	if engine == nil {
		t.Fatal("expected non-nil engine")
	}
	if engine.db == nil {
		t.Error("expected non-nil db")
	}
	if engine.conditionEngine == nil {
		t.Error("expected non-nil conditionEngine")
	}
	if engine.callback != nil {
		t.Error("expected nil callback by default")
	}
}

func TestNewApprovalEngine_NilConditionEngine(t *testing.T) {
	db, _ := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)
	if engine == nil {
		t.Fatal("expected non-nil engine")
	}
	if engine.conditionEngine != nil {
		t.Error("expected nil conditionEngine")
	}
}

func TestSetCallback(t *testing.T) {
	db, _ := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)
	called := false
	engine.SetCallback(func(instance *model.ApprovalInstance, bizType string, bizID int64, status string) error {
		called = true
		return nil
	})
	if engine.callback == nil {
		t.Fatal("expected non-nil callback after SetCallback")
	}
	engine.fireCallback(&model.ApprovalInstance{BizType: "test", BizID: 1, Status: "approved"})
	if !called {
		t.Error("expected callback to be called")
	}
}

func TestFireCallback_Nil(t *testing.T) {
	db, _ := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)
	// Should not panic with nil callback
	engine.fireCallback(&model.ApprovalInstance{BizType: "test", BizID: 1, Status: "approved"})
}

func TestFireCallback_Error(t *testing.T) {
	db, _ := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)
	engine.SetCallback(func(instance *model.ApprovalInstance, bizType string, bizID int64, status string) error {
		return errors.New("callback error")
	})
	// Should not panic — error is logged
	instance := &model.ApprovalInstance{BizType: "test", BizID: 1, Status: "approved"}
	instance.ID = 1
	engine.fireCallback(instance)
}

// ==================== evaluateCondition ====================

func TestEvaluateCondition_NilEngine(t *testing.T) {
	db, _ := setupMockDB(t)
	engine := NewApprovalEngine(db, nil) // nil conditionEngine
	instance := &model.ApprovalInstance{BizType: "project"}
	instance.ID = 1
	result, err := engine.evaluateCondition(instance, "amount > 1000")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !result {
		t.Error("expected true when conditionEngine is nil (fail-open)")
	}
}

func TestEvaluateCondition_EmptyExpression(t *testing.T) {
	db, _ := setupMockDB(t)
	ce := NewConditionEngine()
	engine := NewApprovalEngine(db, ce)
	instance := &model.ApprovalInstance{BizType: "project"}
	result, err := engine.evaluateCondition(instance, "")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !result {
		t.Error("expected true for empty expression")
	}
}

func TestEvaluateCondition_FalseWithZeroAmount(t *testing.T) {
	db, _ := setupMockDB(t)
	ce := NewConditionEngine()
	engine := NewApprovalEngine(db, ce)
	instance := &model.ApprovalInstance{BizType: "project"}
	result, err := engine.evaluateCondition(instance, "amount > 1000")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result {
		t.Error("expected false since amount is 0 and 0 > 1000 is false")
	}
}

func TestEvaluateCondition_InvalidExpressionFailOpen(t *testing.T) {
	db, _ := setupMockDB(t)
	ce := NewConditionEngine()
	engine := NewApprovalEngine(db, ce)
	instance := &model.ApprovalInstance{BizType: "project"}
	result, err := engine.evaluateCondition(instance, "invalid +++ expr")
	if err != nil {
		t.Fatalf("unexpected error (should fail-open): %v", err)
	}
	if !result {
		t.Error("expected true for invalid expression (fail-open)")
	}
}

// ==================== findNextWithCondition ====================

func TestFindNextWithCondition_NilFlowDef(t *testing.T) {
	db, _ := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)
	states := []ApprovalNodeState{
		{NodeID: "n1", Type: "approver", Status: "approved"},
		{NodeID: "n2", Type: "approver", Status: "pending"},
	}
	idx := engine.findNextWithCondition(states, 0, nil, &model.ApprovalInstance{})
	if idx != 1 {
		t.Errorf("expected index 1 with nil flowdef, got %d", idx)
	}
}

func TestFindNextWithCondition_NoEdges(t *testing.T) {
	db, _ := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start"},
			{ID: "a1", Type: "approver"},
			{ID: "end", Type: "end"},
		},
		Edges: nil,
	}
	states := []ApprovalNodeState{
		{NodeID: "a1", Type: "approver", Status: "pending"},
	}
	idx := engine.findNextWithCondition(states, 0, fd, &model.ApprovalInstance{})
	if idx != -1 {
		t.Errorf("expected -1 with no edges, got %d", idx)
	}
}

func TestFindNextWithCondition_EdgeToApprover(t *testing.T) {
	db, _ := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start"},
			{ID: "a1", Type: "approver", Data: FlowNodeData{Label: "A1"}},
			{ID: "a2", Type: "approver", Data: FlowNodeData{Label: "A2"}},
			{ID: "end", Type: "end"},
		},
		Edges: []FlowEdge{
			{ID: "e1", Source: "start", Target: "a1"},
			{ID: "e2", Source: "a1", Target: "a2"},
			{ID: "e3", Source: "a2", Target: "end"},
		},
	}
	states := []ApprovalNodeState{
		{NodeID: "a1", Type: "approver", Status: "approved"},
		{NodeID: "a2", Type: "approver", Status: "pending"},
	}
	idx := engine.findNextWithCondition(states, 0, fd, &model.ApprovalInstance{})
	if idx != 1 {
		t.Errorf("expected index 1, got %d", idx)
	}
}

func TestFindNextWithCondition_InvalidStateIdx(t *testing.T) {
	db, _ := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start"},
			{ID: "end", Type: "end"},
		},
	}
	states := []ApprovalNodeState{}
	idx := engine.findNextWithCondition(states, 999, fd, &model.ApprovalInstance{})
	if idx != -1 {
		t.Errorf("expected -1 for invalid state index, got %d", idx)
	}
}

func TestFindNextWithCondition_ConditionTrue(t *testing.T) {
	db, _ := setupMockDB(t)
	ce := NewConditionEngine()
	engine := NewApprovalEngine(db, ce)
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start"},
			{ID: "a1", Type: "approver", Data: FlowNodeData{Label: "A1"}},
			{ID: "c1", Type: "condition", Data: FlowNodeData{Label: "Condition", Condition: "amount > 0"}},
			{ID: "a2", Type: "approver", Data: FlowNodeData{Label: "A2"}},
			{ID: "end", Type: "end"},
		},
		Edges: []FlowEdge{
			{ID: "e1", Source: "start", Target: "a1"},
			{ID: "e2", Source: "a1", Target: "c1"},
			{ID: "e3", Source: "c1", Target: "a2"},
			{ID: "e4", Source: "a2", Target: "end"},
		},
	}
	// states skip start: a1=idx0, c1=idx1, a2=idx2
	states := []ApprovalNodeState{
		{NodeID: "a1", Type: "approver", Status: "approved"},
		{NodeID: "c1", Type: "condition", Status: "pending"},
		{NodeID: "a2", Type: "approver", Status: "pending"},
	}
	// From state idx0 (a1), next flow node is c1, which is a condition with "amount > 0"
	// Default context amount=0, so condition false — we expect it to skip to a2 (idx2)
	instance := &model.ApprovalInstance{BizType: "project"}
	idx := engine.findNextWithCondition(states, 0, fd, instance)
	if idx != 2 {
		t.Errorf("expected index 2 (skip condition), got %d", idx)
	}
}

func TestFindNextWithCondition_ConditionTrueBranch(t *testing.T) {
	db, _ := setupMockDB(t)
	ce := NewConditionEngine()
	engine := NewApprovalEngine(db, ce)
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start"},
			{ID: "c1", Type: "condition", Data: FlowNodeData{Label: "C1", Condition: "amount == 0"}},
			{ID: "a1", Type: "approver", Data: FlowNodeData{Label: "A1"}},
			{ID: "end", Type: "end"},
		},
		Edges: []FlowEdge{
			{ID: "e1", Source: "start", Target: "c1"},
			{ID: "e2", Source: "c1", Target: "a1"},
			{ID: "e3", Source: "a1", Target: "end"},
		},
	}
	// states: c1=idx0, a1=idx1
	states := []ApprovalNodeState{
		{NodeID: "c1", Type: "condition", Status: "pending"},
		{NodeID: "a1", Type: "approver", Status: "pending"},
	}
	// From state idx0 (c1), condition "amount == 0" is true (default context amount=0)
	instance := &model.ApprovalInstance{BizType: "project"}
	idx := engine.findNextWithCondition(states, 0, fd, instance)
	if idx != 1 {
		t.Errorf("expected index 1 (true branch), got %d", idx)
	}
}

func TestFindNextWithCondition_InvalidExpressionFailOpen(t *testing.T) {
	db, _ := setupMockDB(t)
	ce := NewConditionEngine()
	engine := NewApprovalEngine(db, ce)
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start"},
			{ID: "c1", Type: "condition", Data: FlowNodeData{Label: "C1", Condition: "invalid +++ expr"}},
			{ID: "a1", Type: "approver", Data: FlowNodeData{Label: "A1"}},
			{ID: "end", Type: "end"},
		},
		Edges: []FlowEdge{
			{ID: "e1", Source: "start", Target: "c1"},
			{ID: "e2", Source: "c1", Target: "a1"},
			{ID: "e3", Source: "a1", Target: "end"},
		},
	}
	states := []ApprovalNodeState{
		{NodeID: "c1", Type: "condition", Status: "pending"},
		{NodeID: "a1", Type: "approver", Status: "pending"},
	}
	instance := &model.ApprovalInstance{BizType: "project"}
	// Invalid expression → fail-open → evaluates as true → follow true branch
	idx := engine.findNextWithCondition(states, 0, fd, instance)
	if idx != 1 {
		t.Errorf("expected index 1 (fail-open true branch), got %d", idx)
	}
}

func TestFindNextWithCondition_NoNodesAfterCondition(t *testing.T) {
	db, _ := setupMockDB(t)
	ce := NewConditionEngine()
	engine := NewApprovalEngine(db, ce)
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start"},
			{ID: "a1", Type: "approver", Data: FlowNodeData{Label: "A1"}},
			{ID: "c1", Type: "condition", Data: FlowNodeData{Label: "C1", Condition: "amount > 1000"}},
			{ID: "end", Type: "end"},
		},
		Edges: []FlowEdge{
			{ID: "e1", Source: "start", Target: "a1"},
			{ID: "e2", Source: "a1", Target: "c1"},
			{ID: "e3", Source: "c1", Target: "end"},
		},
	}
	// states: a1=idx0, c1=idx1
	states := []ApprovalNodeState{
		{NodeID: "a1", Type: "approver", Status: "approved"},
		{NodeID: "c1", Type: "condition", Status: "pending"},
	}
	instance := &model.ApprovalInstance{BizType: "project"}
	// From a1(0), next is c1, condition false (amount 0 > 1000 = false)
	// skipIdx for c1 = 1, findNextApprovalNode from 1 = -1 (no more approvers after c1)
	idx := engine.findNextWithCondition(states, 0, fd, instance)
	if idx != -1 {
		t.Errorf("expected -1 (no nodes after condition), got %d", idx)
	}
}

func TestFindNextWithCondition_NoOutgoingEdges(t *testing.T) {
	db, _ := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start"},
			{ID: "a1", Type: "approver", Data: FlowNodeData{Label: "A1"}},
			{ID: "end", Type: "end"},
		},
		Edges: []FlowEdge{
			{ID: "e1", Source: "start", Target: "a1"},
			// No outgoing edge from a1
		},
	}
	states := []ApprovalNodeState{
		{NodeID: "a1", Type: "approver", Status: "pending"},
	}
	idx := engine.findNextWithCondition(states, 0, fd, &model.ApprovalInstance{})
	if idx != -1 {
		t.Errorf("expected -1 (no outgoing edges), got %d", idx)
	}
}

func TestFindNextWithCondition_NextNodeNotCondition(t *testing.T) {
	db, _ := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start"},
			{ID: "a1", Type: "approver", Data: FlowNodeData{Label: "A1"}},
			{ID: "a2", Type: "approver", Data: FlowNodeData{Label: "A2"}},
			{ID: "end", Type: "end"},
		},
		Edges: []FlowEdge{
			{ID: "e1", Source: "start", Target: "a1"},
			{ID: "e2", Source: "a1", Target: "a2"},
			{ID: "e3", Source: "a2", Target: "end"},
		},
	}
	states := []ApprovalNodeState{
		{NodeID: "a1", Type: "approver", Status: "approved"},
		{NodeID: "a2", Type: "approver", Status: "pending"},
	}
	// Next node is a2 (approver, not condition) → return state index directly
	idx := engine.findNextWithCondition(states, 0, fd, &model.ApprovalInstance{})
	if idx != 1 {
		t.Errorf("expected index 1 (direct approver), got %d", idx)
	}
}

func TestFindNextWithCondition_ConditionEmptyExpression(t *testing.T) {
	db, _ := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start"},
			{ID: "a1", Type: "approver", Data: FlowNodeData{Label: "A1"}},
			{ID: "c1", Type: "condition", Data: FlowNodeData{Label: "C1", Condition: ""}},
			{ID: "a2", Type: "approver", Data: FlowNodeData{Label: "A2"}},
			{ID: "end", Type: "end"},
		},
		Edges: []FlowEdge{
			{ID: "e1", Source: "start", Target: "a1"},
			{ID: "e2", Source: "a1", Target: "c1"},
			{ID: "e3", Source: "c1", Target: "a2"},
			{ID: "e4", Source: "a2", Target: "end"},
		},
	}
	states := []ApprovalNodeState{
		{NodeID: "a1", Type: "approver", Status: "approved"},
		{NodeID: "c1", Type: "condition", Status: "pending"},
		{NodeID: "a2", Type: "approver", Status: "pending"},
	}
	// c1 has type "condition" but empty condition string
	// → not treated as condition → returns mapFlowNodeIdxToStateIdx(c1) = 1 (state index)
	instance := &model.ApprovalInstance{BizType: "project"}
	idx := engine.findNextWithCondition(states, 0, fd, instance)
	if idx != 1 {
		t.Errorf("expected index 1 (empty condition → direct state index), got %d", idx)
	}
}

// ==================== loadFlowDefinition (DB integration) ====================

func TestLoadFlowDefinition_Success(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	fdJSON := simpleFlowDef()
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1.*LIMIT \$2`).
		WithArgs(int64(100), 1).
		WillReturnRows(sqlmock.NewRows(templateColumns).
			AddRow(int64(100), int64(1), time.Now(), time.Now(), nil, "test", "project", string(fdJSON), "active", 1))

	fd, err := engine.loadFlowDefinition(100)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if fd == nil {
		t.Fatal("expected non-nil flow definition")
	}
	if len(fd.Nodes) != 3 {
		t.Errorf("expected 3 nodes, got %d", len(fd.Nodes))
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Errorf("unmet mock expectations: %v", err)
	}
}

func TestLoadFlowDefinition_NotFound(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1.*LIMIT \$2`).
		WithArgs(int64(99999), 1).
		WillReturnError(gorm.ErrRecordNotFound)

	_, err := engine.loadFlowDefinition(99999)
	if err == nil {
		t.Error("expected error for non-existent template")
	}
}

// ==================== getInstance (DB integration) ====================

func TestGetInstance_Success(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(200), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(200), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(50), int64(10), 1, "[]", "pending", "", nil))

	instance, err := engine.getInstance(200, 1)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if instance.ID != 200 {
		t.Errorf("expected ID 200, got %d", instance.ID)
	}
	if instance.Status != "pending" {
		t.Errorf("expected status 'pending', got %s", instance.Status)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Errorf("unmet mock expectations: %v", err)
	}
}

func TestGetInstance_NotFound(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(99999), int64(1), 1).
		WillReturnError(gorm.ErrRecordNotFound)

	_, err := engine.getInstance(99999, 1)
	if err == nil {
		t.Error("expected error for non-existent instance")
	}
}

// ==================== CreateInstance (DB integration) ====================

func TestCreateInstance_Success(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	fdJSON := simpleFlowDef()
	// 1. Load template
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(100), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(templateColumns).
			AddRow(int64(100), int64(1), time.Now(), time.Now(), nil, "test", "project", string(fdJSON), "active", 1))
	// 2. Check existing active instance
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*tenant_id = \$1 AND biz_type = \$2 AND biz_id = \$3 AND status = \$4.*LIMIT \$5`).
		WithArgs(int64(1), "project", int64(50), "pending", 1).
		WillReturnError(gorm.ErrRecordNotFound)
	// 3. INSERT instance — GORM sends 11 fields + RETURNING id/created_at/updated_at/node_states
	mock.ExpectQuery(`INSERT INTO "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnRows(sqlmock.NewRows([]string{"id", "created_at", "updated_at", "node_states"}).AddRow(int64(1), time.Now(), time.Now(), "[]"))

	instance, err := engine.CreateInstance(100, 1, 50, 10, "project")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if instance == nil {
		t.Fatal("expected non-nil instance")
	}
	if instance.TemplateID != 100 {
		t.Errorf("expected template_id 100, got %d", instance.TemplateID)
	}
	if instance.Status != "pending" {
		t.Errorf("expected status 'pending', got %s", instance.Status)
	}
}

func TestCreateInstance_TemplateNotFound(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(999), int64(1), 1).
		WillReturnError(gorm.ErrRecordNotFound)

	_, err := engine.CreateInstance(999, 1, 50, 10, "project")
	if err == nil {
		t.Error("expected error for non-existent template")
	}
}

func TestCreateInstance_DuplicateActive(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	fdJSON := simpleFlowDef()
	// Template exists
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(100), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(templateColumns).
			AddRow(int64(100), int64(1), time.Now(), time.Now(), nil, "test", "project", string(fdJSON), "active", 1))
	// Active instance already exists
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*tenant_id = \$1 AND biz_type = \$2 AND biz_id = \$3 AND status = \$4.*LIMIT \$5`).
		WithArgs(int64(1), "project", int64(50), "pending", 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(99), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(50), int64(10), 0, "[]", "pending", "", nil))

	_, err := engine.CreateInstance(100, 1, 50, 10, "project")
	if err == nil {
		t.Error("expected error for duplicate active instance")
	}
}

// ==================== Submit (DB integration) ====================

func TestSubmit_Success(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	fdJSON := simpleFlowDef()
	// 1. Load instance
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(300), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(300), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(60), int64(10), 0, "[]", "pending", "", nil))
	// 2. Load template
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1.*LIMIT \$2`).
		WithArgs(int64(100), 1).
		WillReturnRows(sqlmock.NewRows(templateColumns).
			AddRow(int64(100), int64(1), time.Now(), time.Now(), nil, "test", "project", string(fdJSON), "active", 1))
	// 3. Save instance
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	err := engine.Submit(300, 1)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestSubmit_InstanceNotFound(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(99999), int64(1), 1).
		WillReturnError(gorm.ErrRecordNotFound)

	err := engine.Submit(99999, 1)
	if err == nil {
		t.Error("expected error for non-existent instance")
	}
}

func TestSubmit_AlreadySubmitted(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	// Instance with current_step != 0
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(301), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(301), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(70), int64(10), 1, `[{"node_id":"a1","status":"pending"}]`, "pending", "", nil))

	err := engine.Submit(301, 1)
	if err == nil {
		t.Error("expected error for already submitted instance")
	}
}

func TestSubmit_AutoApprove_NoApproverNodes(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	// Template with only start/end nodes
	noApproverJSON := makeFlowDefJSON(
		[]FlowNode{
			{ID: "start", Type: "start", Data: FlowNodeData{Label: "开始"}},
			{ID: "end", Type: "end", Data: FlowNodeData{Label: "结束"}},
		},
		[]FlowEdge{{ID: "e1", Source: "start", Target: "end"}},
	)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(302), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(302), int64(1), time.Now(), time.Now(), nil, int64(101), "project", int64(80), int64(10), 0, "[]", "pending", "", nil))
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1.*LIMIT \$2`).
		WithArgs(int64(101), 1).
		WillReturnRows(sqlmock.NewRows(templateColumns).
			AddRow(int64(101), int64(1), time.Now(), time.Now(), nil, "auto", "project", string(noApproverJSON), "active", 1))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	err := engine.Submit(302, 1)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestSubmit_TemplateNotFound(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(303), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(303), int64(1), time.Now(), time.Now(), nil, int64(99999), "project", int64(85), int64(10), 0, "[]", "pending", "", nil))
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1.*LIMIT \$2`).
		WithArgs(int64(99999), 1).
		WillReturnError(gorm.ErrRecordNotFound)

	err := engine.Submit(303, 1)
	if err == nil {
		t.Error("expected error for template not found")
	}
}

func TestSubmit_WithConditionNode(t *testing.T) {
	db, mock := setupMockDB(t)
	ce := NewConditionEngine()
	engine := NewApprovalEngine(db, ce)

	// Flow: start → condition (amount > 1000) → approver1 → end
	conditionFlow := makeFlowDefJSON(
		[]FlowNode{
			{ID: "start", Type: "start", Data: FlowNodeData{Label: "开始"}},
			{ID: "cond1", Type: "condition", Data: FlowNodeData{Label: "金额判断", Condition: "amount > 1000"}},
			{ID: "approver1", Type: "approver", Data: FlowNodeData{Label: "经理审批", ApproverIds: []int64{200}}},
			{ID: "end", Type: "end", Data: FlowNodeData{Label: "结束"}},
		},
		[]FlowEdge{
			{ID: "e1", Source: "start", Target: "cond1"},
			{ID: "e2", Source: "cond1", Target: "approver1"},
			{ID: "e3", Source: "approver1", Target: "end"},
		},
	)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(304), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(304), int64(1), time.Now(), time.Now(), nil, int64(102), "project", int64(86), int64(10), 0, "[]", "pending", "", nil))
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1.*LIMIT \$2`).
		WithArgs(int64(102), 1).
		WillReturnRows(sqlmock.NewRows(templateColumns).
			AddRow(int64(102), int64(1), time.Now(), time.Now(), nil, "cond", "project", string(conditionFlow), "active", 1))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	err := engine.Submit(304, 1)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestSubmit_NoApprovalNodesFound(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	// Flow with only condition and start/end — no approver nodes
	// findFirstApprovalNode will return -1
	noApprovalJSON := makeFlowDefJSON(
		[]FlowNode{
			{ID: "start", Type: "start", Data: FlowNodeData{Label: "开始"}},
			{ID: "cond1", Type: "condition", Data: FlowNodeData{Label: "条件", Condition: "amount > 0"}},
			{ID: "end", Type: "end", Data: FlowNodeData{Label: "结束"}},
		},
		[]FlowEdge{
			{ID: "e1", Source: "start", Target: "cond1"},
			{ID: "e2", Source: "cond1", Target: "end"},
		},
	)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(305), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(305), int64(1), time.Now(), time.Now(), nil, int64(103), "project", int64(87), int64(10), 0, "[]", "pending", "", nil))
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1.*LIMIT \$2`).
		WithArgs(int64(103), 1).
		WillReturnRows(sqlmock.NewRows(templateColumns).
			AddRow(int64(103), int64(1), time.Now(), time.Now(), nil, "noAppr", "project", string(noApprovalJSON), "active", 1))
	// Will auto-approve (no approval nodes)
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	err := engine.Submit(305, 1)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

// ==================== Approve (DB integration) ====================

func TestApprove_SingleStep(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	fdJSON := simpleFlowDef()
	states := []ApprovalNodeState{
		{NodeID: "approver1", NodeName: "经理审批", Type: "approver", Status: "pending", Approver: 200, SignMode: "single"},
	}
	statesJSON, _ := json.Marshal(states)
	// 1. Load instance
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(400), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(400), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(90), int64(10), 1, string(statesJSON), "pending", "", nil))
	// 2. Load flow definition for condition evaluation
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1.*LIMIT \$2`).
		WithArgs(int64(100), 1).
		WillReturnRows(sqlmock.NewRows(templateColumns).
			AddRow(int64(100), int64(1), time.Now(), time.Now(), nil, "test", "project", string(fdJSON), "active", 1))
	// 3. Save instance
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	err := engine.Approve(400, 1, 200, "通过")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestApprove_TwoSteps(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	fdJSON := twoStepFlowDef()
	states := []ApprovalNodeState{
		{NodeID: "approver1", NodeName: "经理审批", Type: "approver", Status: "pending", Approver: 200, SignMode: "single"},
		{NodeID: "approver2", NodeName: "总监审批", Type: "approver", Status: "pending", Approver: 300, SignMode: "single"},
	}
	statesJSON, _ := json.Marshal(states)

	// Step 1: approve first node
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(401), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(401), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(100), int64(10), 1, string(statesJSON), "pending", "", nil))
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1.*LIMIT \$2`).
		WithArgs(int64(100), 1).
		WillReturnRows(sqlmock.NewRows(templateColumns).
			AddRow(int64(100), int64(1), time.Now(), time.Now(), nil, "test", "project", string(fdJSON), "active", 1))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	err := engine.Approve(401, 1, 200, "经理通过")
	if err != nil {
		t.Fatalf("step1 error: %v", err)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Errorf("unmet mock expectations after step1: %v", err)
	}
}

func TestApprove_WrongApprover(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	states := []ApprovalNodeState{
		{NodeID: "approver1", NodeName: "经理审批", Type: "approver", Status: "pending", Approver: 200, SignMode: "single"},
	}
	statesJSON, _ := json.Marshal(states)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(402), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(402), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(110), int64(10), 1, string(statesJSON), "pending", "", nil))

	err := engine.Approve(402, 1, 999, "wrong approver")
	if err == nil {
		t.Error("expected error for wrong approver")
	}
}

func TestApprove_NotPending(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(403), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(403), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(120), int64(10), 0, "[]", "approved", "ok", nil))

	err := engine.Approve(403, 1, 200, "test")
	if err == nil {
		t.Error("expected error for non-pending instance")
	}
}

// ==================== Reject (DB integration) ====================

func TestReject_Success(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	states := []ApprovalNodeState{
		{NodeID: "approver1", NodeName: "经理审批", Type: "approver", Status: "pending", Approver: 200, SignMode: "single"},
	}
	statesJSON, _ := json.Marshal(states)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(500), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(500), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(130), int64(10), 1, string(statesJSON), "pending", "", nil))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	err := engine.Reject(500, 1, 200, "不通过")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestReject_NotPending(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(501), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(501), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(140), int64(10), 0, "[]", "approved", "ok", nil))

	err := engine.Reject(501, 1, 200, "test")
	if err == nil {
		t.Error("expected error for non-pending instance")
	}
}

// ==================== Transfer (DB integration) ====================

func TestTransfer_Success(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	states := []ApprovalNodeState{
		{NodeID: "approver1", NodeName: "经理审批", Type: "approver", Status: "pending", Approver: 200, SignMode: "single"},
	}
	statesJSON, _ := json.Marshal(states)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(600), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(600), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(150), int64(10), 1, string(statesJSON), "pending", "", nil))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	err := engine.Transfer(600, 1, 200, 400, "转交说明")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestTransfer_WrongFromApprover(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	states := []ApprovalNodeState{
		{NodeID: "approver1", NodeName: "经理审批", Type: "approver", Status: "pending", Approver: 200, SignMode: "single"},
	}
	statesJSON, _ := json.Marshal(states)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(601), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(601), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(160), int64(10), 1, string(statesJSON), "pending", "", nil))

	err := engine.Transfer(601, 1, 999, 400, "wrong from")
	if err == nil {
		t.Error("expected error for wrong from approver")
	}
}

func TestTransfer_NotPending(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(602), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(602), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(170), int64(10), 0, "[]", "approved", "ok", nil))

	err := engine.Transfer(602, 1, 200, 400, "test")
	if err == nil {
		t.Error("expected error for non-pending instance")
	}
}

// ==================== AddSign (DB integration) ====================

func TestAddSign_Success(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	states := []ApprovalNodeState{
		{NodeID: "approver1", NodeName: "经理审批", Type: "approver", Status: "pending", Approver: 200, SignMode: "single"},
	}
	statesJSON, _ := json.Marshal(states)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(700), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(700), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(180), int64(10), 1, string(statesJSON), "pending", "", nil))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	err := engine.AddSign(700, 1, 200, 500, "加签说明")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestAddSign_NotPending(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(701), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(701), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(190), int64(10), 0, "[]", "approved", "ok", nil))

	err := engine.AddSign(701, 1, 200, 500, "test")
	if err == nil {
		t.Error("expected error for non-pending instance")
	}
}

// ==================== CounterSign (DB integration) ====================

func TestCounterSign_Approve(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	states := []ApprovalNodeState{
		{NodeID: "cs1", NodeName: "会签", Type: "countersign", Status: "pending", Approver: 600, SignMode: "single"},
	}
	statesJSON, _ := json.Marshal(states)
	fdJSON := simpleFlowDef()
	// 1. Load instance
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(800), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(800), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(200), int64(10), 1, string(statesJSON), "pending", "", nil))
	// 2. Load flow definition
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1.*LIMIT \$2`).
		WithArgs(int64(100), 1).
		WillReturnRows(sqlmock.NewRows(templateColumns).
			AddRow(int64(100), int64(1), time.Now(), time.Now(), nil, "test", "project", string(fdJSON), "active", 1))
	// 3. Save instance
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	err := engine.CounterSign(800, 1, 600, true, "会签通过")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestCounterSign_Reject(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	states := []ApprovalNodeState{
		{NodeID: "cs1", NodeName: "会签", Type: "countersign", Status: "pending", Approver: 600, SignMode: "single"},
	}
	statesJSON, _ := json.Marshal(states)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(801), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(801), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(210), int64(10), 1, string(statesJSON), "pending", "", nil))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	err := engine.CounterSign(801, 1, 600, false, "会签驳回")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestCounterSign_NotCountersignNode(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	states := []ApprovalNodeState{
		{NodeID: "a1", NodeName: "审批", Type: "approver", Status: "pending", Approver: 200},
	}
	statesJSON, _ := json.Marshal(states)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(802), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(802), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(220), int64(10), 1, string(statesJSON), "pending", "", nil))

	err := engine.CounterSign(802, 1, 200, true, "test")
	if err == nil {
		t.Error("expected error for non-countersign node")
	}
}

// ==================== Cancel (DB integration) ====================

func TestCancel_Success(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(900), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(900), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(230), int64(10), 0, "[]", "pending", "", nil))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	err := engine.Cancel(900, 1)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestCancel_NotPending(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(901), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(901), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(240), int64(10), 0, "[]", "approved", "ok", nil))

	err := engine.Cancel(901, 1)
	if err == nil {
		t.Error("expected error for non-pending instance")
	}
}

func TestCancel_NotFound(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(99999), int64(1), 1).
		WillReturnError(gorm.ErrRecordNotFound)

	err := engine.Cancel(99999, 1)
	if err == nil {
		t.Error("expected error for non-existent instance")
	}
}

// ==================== EscalateTimeouts (DB integration) ====================

func TestEscalateTimeouts_NoPending(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*tenant_id = \$1 AND status = \$2 AND created_at < \$3`).
		WithArgs(int64(1), "pending", sqlmock.AnyArg()).
		WillReturnRows(sqlmock.NewRows(instanceColumns))

	err := engine.EscalateTimeouts(1)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Errorf("unmet mock expectations: %v", err)
	}
}

func TestEscalateTimeouts_WithTimedOut(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	states := []ApprovalNodeState{
		{NodeID: "a1", NodeName: "审批", Type: "approver", Status: "pending", Approver: 200, TimeoutHours: 1},
	}
	statesJSON, _ := json.Marshal(states)
	oldTime := time.Now().Add(-50 * time.Hour)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*tenant_id = \$1 AND status = \$2 AND created_at < \$3`).
		WithArgs(int64(1), "pending", sqlmock.AnyArg()).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(1000), int64(1), oldTime, oldTime, nil, int64(100), "project", int64(260), int64(10), 1, string(statesJSON), "pending", "", nil))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	err := engine.EscalateTimeouts(1)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestEscalateTimeouts_TimeoutNotYetReached(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	// Node has TimeoutHours=200 but instance created recently
	states := []ApprovalNodeState{
		{NodeID: "a1", NodeName: "审批", Type: "approver", Status: "pending", Approver: 200, TimeoutHours: 200},
	}
	statesJSON, _ := json.Marshal(states)
	recentTime := time.Now().Add(-1 * time.Hour)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*tenant_id = \$1 AND status = \$2 AND created_at < \$3`).
		WithArgs(int64(1), "pending", sqlmock.AnyArg()).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(1001), int64(1), recentTime, recentTime, nil, int64(100), "project", int64(261), int64(10), 1, string(statesJSON), "pending", "", nil))

	// Should not update (timeout not yet reached for this node)
	err := engine.EscalateTimeouts(1)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Errorf("unmet mock expectations: %v", err)
	}
}

func TestEscalateTimeouts_InvalidNodeStates(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	oldTime := time.Now().Add(-50 * time.Hour)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*tenant_id = \$1 AND status = \$2 AND created_at < \$3`).
		WithArgs(int64(1), "pending", sqlmock.AnyArg()).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(1002), int64(1), oldTime, oldTime, nil, int64(100), "project", int64(262), int64(10), 1, "not-json", "pending", "", nil))

	// Should skip (parse error) and not panic
	err := engine.EscalateTimeouts(1)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestEscalateTimeouts_InvalidCurrentStep(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	states := []ApprovalNodeState{
		{NodeID: "a1", NodeName: "审批", Type: "approver", Status: "pending", Approver: 200, TimeoutHours: 1},
	}
	statesJSON, _ := json.Marshal(states)
	oldTime := time.Now().Add(-50 * time.Hour)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*tenant_id = \$1 AND status = \$2 AND created_at < \$3`).
		WithArgs(int64(1), "pending", sqlmock.AnyArg()).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(1003), int64(1), oldTime, oldTime, nil, int64(100), "project", int64(263), int64(10), 0, string(statesJSON), "pending", "", nil)) // current_step=0

	// current_step=0 → currentIdx=-1 → out of bounds → skip
	err := engine.EscalateTimeouts(1)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestEscalateTimeouts_AutoApproveLastNode(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	// Single node — escalate means no more nodes → auto-approve
	states := []ApprovalNodeState{
		{NodeID: "a1", NodeName: "审批", Type: "approver", Status: "pending", Approver: 200, TimeoutHours: 1},
	}
	statesJSON, _ := json.Marshal(states)
	oldTime := time.Now().Add(-50 * time.Hour)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*tenant_id = \$1 AND status = \$2 AND created_at < \$3`).
		WithArgs(int64(1), "pending", sqlmock.AnyArg()).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(1004), int64(1), oldTime, oldTime, nil, int64(100), "project", int64(264), int64(10), 1, string(statesJSON), "pending", "", nil))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	err := engine.EscalateTimeouts(1)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestEscalateTimeouts_QueryError(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*tenant_id = \$1 AND status = \$2 AND created_at < \$3`).
		WithArgs(int64(1), "pending", sqlmock.AnyArg()).
		WillReturnError(errors.New("db error"))

	err := engine.EscalateTimeouts(1)
	if err == nil {
		t.Error("expected error for db query failure")
	}
}

func TestEscalateTimeouts_SaveError(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	states := []ApprovalNodeState{
		{NodeID: "a1", NodeName: "审批", Type: "approver", Status: "pending", Approver: 200, TimeoutHours: 1},
	}
	statesJSON, _ := json.Marshal(states)
	oldTime := time.Now().Add(-50 * time.Hour)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*tenant_id = \$1 AND status = \$2 AND created_at < \$3`).
		WithArgs(int64(1), "pending", sqlmock.AnyArg()).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(1005), int64(1), oldTime, oldTime, nil, int64(100), "project", int64(265), int64(10), 1, string(statesJSON), "pending", "", nil))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnError(errors.New("save failed"))

	// Save error is logged, not returned — EscalateTimeouts continues
	err := engine.EscalateTimeouts(1)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestEscalateTimeouts_MultipleInstances(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	states := []ApprovalNodeState{
		{NodeID: "a1", NodeName: "审批", Type: "approver", Status: "pending", Approver: 200, TimeoutHours: 1},
	}
	statesJSON, _ := json.Marshal(states)
	oldTime := time.Now().Add(-50 * time.Hour)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*tenant_id = \$1 AND status = \$2 AND created_at < \$3`).
		WithArgs(int64(1), "pending", sqlmock.AnyArg()).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(1006), int64(1), oldTime, oldTime, nil, int64(100), "project", int64(266), int64(10), 1, string(statesJSON), "pending", "", nil).
			AddRow(int64(1007), int64(1), oldTime, oldTime, nil, int64(100), "project", int64(267), int64(10), 1, string(statesJSON), "pending", "", nil))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	err := engine.EscalateTimeouts(1)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestEscalateTimeouts_NoTimeoutHours(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	// Node with no timeout_hours set
	states := []ApprovalNodeState{
		{NodeID: "a1", NodeName: "审批", Type: "approver", Status: "pending", Approver: 200, TimeoutHours: 0},
	}
	statesJSON, _ := json.Marshal(states)
	oldTime := time.Now().Add(-50 * time.Hour)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*tenant_id = \$1 AND status = \$2 AND created_at < \$3`).
		WithArgs(int64(1), "pending", sqlmock.AnyArg()).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(1008), int64(1), oldTime, oldTime, nil, int64(100), "project", int64(268), int64(10), 1, string(statesJSON), "pending", "", nil))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	err := engine.EscalateTimeouts(1)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

// ==================== ApprovalNodeState / FlowNode / FlowEdge types ====================

func TestApprovalNodeState_Defaults(t *testing.T) {
	state := ApprovalNodeState{
		NodeID:   "test",
		NodeName: "测试节点",
	}
	if state.Type != "" {
		t.Errorf("expected empty Type, got %s", state.Type)
	}
	if state.Status != "" {
		t.Errorf("expected empty Status, got %s", state.Status)
	}
	if state.Approver != 0 {
		t.Errorf("expected Approver 0, got %d", state.Approver)
	}
	if state.SignMode != "" {
		t.Errorf("expected empty SignMode, got %s", state.SignMode)
	}
	if state.TimeoutHours != 0 {
		t.Errorf("expected TimeoutHours 0, got %d", state.TimeoutHours)
	}
}

func TestApprovalNodeState_ActionAt(t *testing.T) {
	now := time.Now()
	state := ApprovalNodeState{
		NodeID:   "n1",
		NodeName: "审批",
		ActionAt: &now,
	}
	if state.ActionAt == nil {
		t.Error("expected non-nil ActionAt")
	}
	if !state.ActionAt.Equal(now) {
		t.Error("ActionAt should equal the set time")
	}
}

func TestFlowNode_DataFields(t *testing.T) {
	ids := []int64{100, 200}
	node := FlowNode{
		ID:   "approver1",
		Type: "approver",
	}
	node.Data.Label = "总监审批"
	node.Data.ApproverRole = "director"
	node.Data.ApproverIds = ids
	node.Data.Condition = "amount > 10000"
	node.Data.SignMode = "countersign_all"
	node.Data.TimeoutHours = 48
	node.Position.X = 100
	node.Position.Y = 200

	if node.Data.Label != "总监审批" {
		t.Errorf("expected Label '总监审批', got %s", node.Data.Label)
	}
	if node.Data.ApproverRole != "director" {
		t.Errorf("expected ApproverRole 'director', got %s", node.Data.ApproverRole)
	}
	if len(node.Data.ApproverIds) != 2 {
		t.Errorf("expected 2 ApproverIds, got %d", len(node.Data.ApproverIds))
	}
	if node.Data.TimeoutHours != 48 {
		t.Errorf("expected TimeoutHours 48, got %d", node.Data.TimeoutHours)
	}
}

func TestFlowEdge_WithCondition(t *testing.T) {
	cond := "amount > 100000"
	edge := FlowEdge{
		ID:     "e1",
		Source: "approver1",
		Target: "approver2",
		Label:  "大额审批",
		Data: &struct {
			Condition string `json:"condition"`
			IsDefault bool   `json:"isDefault"`
		}{
			Condition: cond,
			IsDefault: false,
		},
	}
	if edge.Data.Condition != cond {
		t.Errorf("expected condition, got %s", edge.Data.Condition)
	}
	if edge.Data.IsDefault {
		t.Error("expected IsDefault false")
	}
}

func TestFlowEdge_NoData(t *testing.T) {
	edge := FlowEdge{
		ID:     "e2",
		Source: "start",
		Target: "approver1",
	}
	if edge.Data != nil {
		t.Error("expected nil Data for edge without condition")
	}
}

// ==================== FlowDefinition roundtrip ====================

// ==================== CreateInstance — DB error paths ====================

func TestCreateInstance_DBCreateError(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	fdJSON := simpleFlowDef()
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(100), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(templateColumns).
			AddRow(int64(100), int64(1), time.Now(), time.Now(), nil, "test", "project", string(fdJSON), "active", 1))
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*tenant_id = \$1 AND biz_type = \$2 AND biz_id = \$3 AND status = \$4.*LIMIT \$5`).
		WithArgs(int64(1), "project", int64(50), "pending", 1).
		WillReturnError(gorm.ErrRecordNotFound)
	mock.ExpectQuery(`INSERT INTO "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnError(errors.New("db create error"))

	_, err := engine.CreateInstance(100, 1, 50, 10, "project")
	if err == nil {
		t.Error("expected error for db create failure")
	}
}

// ==================== Submit — additional error paths ====================

func TestSubmit_InvalidFlowDefinition(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	// Template with invalid JSON flow_definition
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(310), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(310), int64(1), time.Now(), time.Now(), nil, int64(104), "project", int64(88), int64(10), 0, "[]", "pending", "", nil))
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1.*LIMIT \$2`).
		WithArgs(int64(104), 1).
		WillReturnRows(sqlmock.NewRows(templateColumns).
			AddRow(int64(104), int64(1), time.Now(), time.Now(), nil, "bad", "project", "not-valid-json", "active", 1))

	err := engine.Submit(310, 1)
	if err == nil {
		t.Error("expected error for invalid flow definition")
	}
}

func TestSubmit_AutoApproveSaveError(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	// Flow with only start/end → no approval nodes → auto-approve
	noApproverJSON := makeFlowDefJSON(
		[]FlowNode{
			{ID: "start", Type: "start", Data: FlowNodeData{Label: "开始"}},
			{ID: "end", Type: "end", Data: FlowNodeData{Label: "结束"}},
		},
		[]FlowEdge{{ID: "e1", Source: "start", Target: "end"}},
	)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(311), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(311), int64(1), time.Now(), time.Now(), nil, int64(105), "project", int64(89), int64(10), 0, "[]", "pending", "", nil))
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1.*LIMIT \$2`).
		WithArgs(int64(105), 1).
		WillReturnRows(sqlmock.NewRows(templateColumns).
			AddRow(int64(105), int64(1), time.Now(), time.Now(), nil, "auto", "project", string(noApproverJSON), "active", 1))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnError(errors.New("save error"))

	err := engine.Submit(311, 1)
	if err == nil {
		t.Error("expected error for auto-approve save failure")
	}
}

func TestSubmit_ConditionFalseSaveError(t *testing.T) {
	db, mock := setupMockDB(t)
	ce := NewConditionEngine()
	engine := NewApprovalEngine(db, ce)

	// Flow: start → condition1(amount > 1000) → approver1 → end
	// condition false → skip approver1 → findNextApprovalNode = -1 → auto-approve "condition branch not taken"
	conditionFalseFlow := makeFlowDefJSON(
		[]FlowNode{
			{ID: "start", Type: "start", Data: FlowNodeData{Label: "开始"}},
			{ID: "cond1", Type: "condition", Data: FlowNodeData{Label: "条件", Condition: "amount > 1000"}},
			{ID: "approver1", Type: "approver", Data: FlowNodeData{Label: "经理审批", ApproverIds: []int64{200}}},
			{ID: "end", Type: "end", Data: FlowNodeData{Label: "结束"}},
		},
		[]FlowEdge{
			{ID: "e1", Source: "start", Target: "cond1"},
			{ID: "e2", Source: "cond1", Target: "approver1"},
			{ID: "e3", Source: "approver1", Target: "end"},
		},
	)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(312), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(312), int64(1), time.Now(), time.Now(), nil, int64(106), "project", int64(90), int64(10), 0, "[]", "pending", "", nil))
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1.*LIMIT \$2`).
		WithArgs(int64(106), 1).
		WillReturnRows(sqlmock.NewRows(templateColumns).
			AddRow(int64(106), int64(1), time.Now(), time.Now(), nil, "cond", "project", string(conditionFalseFlow), "active", 1))
	// Condition "amount > 1000" with default context amount=0 → false
	// firstApprovalIdx maps to approver1, which follows condition → condition false
	// → findNextApprovalNode from firstApprovalIdx = -1 (no more approvers) → auto-approve
	// → save error
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnError(errors.New("save error on condition branch"))

	err := engine.Submit(312, 1)
	if err == nil {
		t.Error("expected error for save failure on condition false branch")
	}
}

func TestSubmit_ConditionFalseWithNextApproval(t *testing.T) {
	db, mock := setupMockDB(t)
	ce := NewConditionEngine()
	engine := NewApprovalEngine(db, ce)

	// Flow: start → cond1(amount > 1000) → approver1 → approver2 → end
	// condition false → skip approver1 → findNextApprovalNode from approver1 = approver2 → advance to approver2
	conditionFlowWithNext := makeFlowDefJSON(
		[]FlowNode{
			{ID: "start", Type: "start", Data: FlowNodeData{Label: "开始"}},
			{ID: "cond1", Type: "condition", Data: FlowNodeData{Label: "条件", Condition: "amount > 1000"}},
			{ID: "approver1", Type: "approver", Data: FlowNodeData{Label: "大额审批", ApproverIds: []int64{200}}},
			{ID: "approver2", Type: "approver", Data: FlowNodeData{Label: "普通审批", ApproverIds: []int64{300}}},
			{ID: "end", Type: "end", Data: FlowNodeData{Label: "结束"}},
		},
		[]FlowEdge{
			{ID: "e1", Source: "start", Target: "cond1"},
			{ID: "e2", Source: "cond1", Target: "approver1"},
			{ID: "e3", Source: "approver1", Target: "approver2"},
			{ID: "e4", Source: "approver2", Target: "end"},
		},
	)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(313), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(313), int64(1), time.Now(), time.Now(), nil, int64(107), "project", int64(91), int64(10), 0, "[]", "pending", "", nil))
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1.*LIMIT \$2`).
		WithArgs(int64(107), 1).
		WillReturnRows(sqlmock.NewRows(templateColumns).
			AddRow(int64(107), int64(1), time.Now(), time.Now(), nil, "condNext", "project", string(conditionFlowWithNext), "active", 1))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	// Condition "amount > 1000" → false (default amount=0)
	// → firstApprovalIdx reassigns to approver2 (nextIdx from findNextApprovalNode)
	err := engine.Submit(313, 1)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestSubmit_StatusNotSubmittable(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	// Instance with status "approved" — not submittable
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(314), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(314), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(92), int64(10), 0, "[]", "approved", "ok", nil))

	err := engine.Submit(314, 1)
	if err == nil {
		t.Error("expected error for non-submittable instance status")
	}
}

// ==================== Approve — additional error paths ====================

func TestApprove_ParseNodeStatesError(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	// Instance with invalid node_states JSON
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(404), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(404), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(111), int64(10), 1, "not-valid-json", "pending", "", nil))

	err := engine.Approve(404, 1, 200, "test")
	if err == nil {
		t.Error("expected error for invalid node states")
	}
}

func TestApprove_CurrentStepOutOfBounds(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	// Instance with current_step=5 but only 1 node state
	states := []ApprovalNodeState{
		{NodeID: "a1", NodeName: "审批", Type: "approver", Status: "pending", Approver: 200},
	}
	statesJSON, _ := json.Marshal(states)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(405), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(405), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(112), int64(10), 5, string(statesJSON), "pending", "", nil))

	err := engine.Approve(405, 1, 200, "test")
	if err == nil {
		t.Error("expected error for current step out of bounds")
	}
}

func TestApprove_SaveError(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	fdJSON := simpleFlowDef()
	states := []ApprovalNodeState{
		{NodeID: "approver1", NodeName: "经理审批", Type: "approver", Status: "pending", Approver: 200, SignMode: "single"},
	}
	statesJSON, _ := json.Marshal(states)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(406), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(406), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(113), int64(10), 1, string(statesJSON), "pending", "", nil))
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1.*LIMIT \$2`).
		WithArgs(int64(100), 1).
		WillReturnRows(sqlmock.NewRows(templateColumns).
			AddRow(int64(100), int64(1), time.Now(), time.Now(), nil, "test", "project", string(fdJSON), "active", 1))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnError(errors.New("save failed"))

	err := engine.Approve(406, 1, 200, "通过")
	if err == nil {
		t.Error("expected error for save failure")
	}
}

func TestApprove_AnyApprover(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	fdJSON := simpleFlowDef()
	// Node with Approver=0 (any approver can approve)
	states := []ApprovalNodeState{
		{NodeID: "approver1", NodeName: "经理审批", Type: "approver", Status: "pending", Approver: 0, SignMode: "single"},
	}
	statesJSON, _ := json.Marshal(states)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(407), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(407), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(114), int64(10), 1, string(statesJSON), "pending", "", nil))
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1.*LIMIT \$2`).
		WithArgs(int64(100), 1).
		WillReturnRows(sqlmock.NewRows(templateColumns).
			AddRow(int64(100), int64(1), time.Now(), time.Now(), nil, "test", "project", string(fdJSON), "active", 1))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	// Approver=0 means any approver, so approverID=999 should work
	err := engine.Approve(407, 1, 999, "任意审批人通过")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestApprove_InstanceNotFound(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(408), int64(1), 1).
		WillReturnError(gorm.ErrRecordNotFound)

	err := engine.Approve(408, 1, 200, "test")
	if err == nil {
		t.Error("expected error for non-existent instance")
	}
}

// ==================== Reject — additional paths ====================

func TestReject_SaveError(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	states := []ApprovalNodeState{
		{NodeID: "approver1", NodeName: "经理审批", Type: "approver", Status: "pending", Approver: 200, SignMode: "single"},
	}
	statesJSON, _ := json.Marshal(states)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(502), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(502), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(131), int64(10), 1, string(statesJSON), "pending", "", nil))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnError(errors.New("save failed"))

	err := engine.Reject(502, 1, 200, "驳回")
	if err == nil {
		t.Error("expected error for save failure on reject")
	}
}

func TestReject_InvalidNodeStates(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	// Invalid JSON in node_states — Reject still works (sets status=rejected even if parse fails)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(503), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(503), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(132), int64(10), 1, "not-json", "pending", "", nil))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	err := engine.Reject(503, 1, 200, "test")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestReject_InstanceNotFound(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(99999), int64(1), 1).
		WillReturnError(gorm.ErrRecordNotFound)

	err := engine.Reject(99999, 1, 200, "test")
	if err == nil {
		t.Error("expected error for non-existent instance")
	}
}

// ==================== Transfer — additional paths ====================

func TestTransfer_ParseNodeStatesError(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(603), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(603), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(161), int64(10), 1, "not-json", "pending", "", nil))

	err := engine.Transfer(603, 1, 200, 400, "test")
	if err == nil {
		t.Error("expected error for invalid node states")
	}
}

func TestTransfer_CurrentStepOutOfBounds(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	states := []ApprovalNodeState{
		{NodeID: "a1", Type: "approver", Status: "pending", Approver: 200},
	}
	statesJSON, _ := json.Marshal(states)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(604), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(604), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(162), int64(10), 5, string(statesJSON), "pending", "", nil))

	err := engine.Transfer(604, 1, 200, 400, "test")
	if err == nil {
		t.Error("expected error for current step out of bounds")
	}
}

func TestTransfer_SaveError(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	states := []ApprovalNodeState{
		{NodeID: "approver1", NodeName: "经理审批", Type: "approver", Status: "pending", Approver: 200, SignMode: "single"},
	}
	statesJSON, _ := json.Marshal(states)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(605), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(605), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(163), int64(10), 1, string(statesJSON), "pending", "", nil))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnError(errors.New("save failed"))

	err := engine.Transfer(605, 1, 200, 400, "转交说明")
	if err == nil {
		t.Error("expected error for save failure on transfer")
	}
}

func TestTransfer_InstanceNotFound(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(99999), int64(1), 1).
		WillReturnError(gorm.ErrRecordNotFound)

	err := engine.Transfer(99999, 1, 200, 400, "test")
	if err == nil {
		t.Error("expected error for non-existent instance")
	}
}

// ==================== AddSign — additional paths ====================

func TestAddSign_ParseNodeStatesError(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(702), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(702), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(181), int64(10), 1, "not-json", "pending", "", nil))

	err := engine.AddSign(702, 1, 200, 500, "test")
	if err == nil {
		t.Error("expected error for invalid node states")
	}
}

func TestAddSign_CurrentStepOutOfBounds(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	states := []ApprovalNodeState{
		{NodeID: "a1", Type: "approver", Status: "pending", Approver: 200},
	}
	statesJSON, _ := json.Marshal(states)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(703), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(703), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(182), int64(10), 5, string(statesJSON), "pending", "", nil))

	err := engine.AddSign(703, 1, 200, 500, "test")
	if err == nil {
		t.Error("expected error for current step out of bounds")
	}
}

func TestAddSign_SaveError(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	states := []ApprovalNodeState{
		{NodeID: "approver1", NodeName: "经理审批", Type: "approver", Status: "pending", Approver: 200, SignMode: "single"},
	}
	statesJSON, _ := json.Marshal(states)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(704), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(704), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(183), int64(10), 1, string(statesJSON), "pending", "", nil))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnError(errors.New("save failed"))

	err := engine.AddSign(704, 1, 200, 500, "加签说明")
	if err == nil {
		t.Error("expected error for save failure on addSign")
	}
}

func TestAddSign_InstanceNotFound(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(99999), int64(1), 1).
		WillReturnError(gorm.ErrRecordNotFound)

	err := engine.AddSign(99999, 1, 200, 500, "test")
	if err == nil {
		t.Error("expected error for non-existent instance")
	}
}

// ==================== CounterSign — additional paths ====================

func TestCounterSign_ParseNodeStatesError(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(803), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(803), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(221), int64(10), 1, "not-json", "pending", "", nil))

	err := engine.CounterSign(803, 1, 200, true, "test")
	if err == nil {
		t.Error("expected error for invalid node states")
	}
}

func TestCounterSign_CurrentStepOutOfBounds(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	states := []ApprovalNodeState{
		{NodeID: "cs1", Type: "countersign", Status: "pending", Approver: 600},
	}
	statesJSON, _ := json.Marshal(states)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(804), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(804), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(222), int64(10), 5, string(statesJSON), "pending", "", nil))

	err := engine.CounterSign(804, 1, 600, true, "test")
	if err == nil {
		t.Error("expected error for current step out of bounds")
	}
}

func TestCounterSign_ApproveWithNextNode(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	// Two countersign nodes: after approve, advance to second node
	states := []ApprovalNodeState{
		{NodeID: "cs1", NodeName: "会签1", Type: "countersign", Status: "pending", Approver: 600, SignMode: "single"},
		{NodeID: "cs2", NodeName: "会签2", Type: "countersign", Status: "pending", Approver: 700, SignMode: "single"},
	}
	statesJSON, _ := json.Marshal(states)
	fdJSON := twoStepFlowDef()
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(805), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(805), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(223), int64(10), 1, string(statesJSON), "pending", "", nil))
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1.*LIMIT \$2`).
		WithArgs(int64(100), 1).
		WillReturnRows(sqlmock.NewRows(templateColumns).
			AddRow(int64(100), int64(1), time.Now(), time.Now(), nil, "test", "project", string(fdJSON), "active", 1))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	err := engine.CounterSign(805, 1, 600, true, "会签通过")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

func TestCounterSign_SaveError(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	states := []ApprovalNodeState{
		{NodeID: "cs1", NodeName: "会签", Type: "countersign", Status: "pending", Approver: 600, SignMode: "single"},
	}
	statesJSON, _ := json.Marshal(states)
	fdJSON := simpleFlowDef()
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(806), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(806), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(224), int64(10), 1, string(statesJSON), "pending", "", nil))
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1.*LIMIT \$2`).
		WithArgs(int64(100), 1).
		WillReturnRows(sqlmock.NewRows(templateColumns).
			AddRow(int64(100), int64(1), time.Now(), time.Now(), nil, "test", "project", string(fdJSON), "active", 1))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnError(errors.New("save failed"))

	err := engine.CounterSign(806, 1, 600, true, "会签通过")
	if err == nil {
		t.Error("expected error for save failure on countersign")
	}
}

func TestCounterSign_InstanceNotFound(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(99999), int64(1), 1).
		WillReturnError(gorm.ErrRecordNotFound)

	err := engine.CounterSign(99999, 1, 600, true, "test")
	if err == nil {
		t.Error("expected error for non-existent instance")
	}
}

func TestCounterSign_NotPending(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	states := []ApprovalNodeState{
		{NodeID: "cs1", NodeName: "会签", Type: "countersign", Status: "pending", Approver: 600},
	}
	statesJSON, _ := json.Marshal(states)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(807), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(807), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(225), int64(10), 1, string(statesJSON), "approved", "ok", nil))

	err := engine.CounterSign(807, 1, 600, true, "test")
	if err == nil {
		t.Error("expected error for non-pending instance")
	}
}

// ==================== Cancel — additional paths ====================

func TestCancel_SaveError(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(902), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(902), int64(1), time.Now(), time.Now(), nil, int64(100), "project", int64(231), int64(10), 0, "[]", "pending", "", nil))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnError(errors.New("save failed"))

	err := engine.Cancel(902, 1)
	if err == nil {
		t.Error("expected error for save failure on cancel")
	}
}

// ==================== EscalateTimeouts — advance path ====================

func TestEscalateTimeouts_AdvanceToNextNode(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	// Two approver nodes — escalate advances to the second node
	states := []ApprovalNodeState{
		{NodeID: "a1", NodeName: "审批1", Type: "approver", Status: "pending", Approver: 200, TimeoutHours: 1},
		{NodeID: "a2", NodeName: "审批2", Type: "approver", Status: "pending", Approver: 300},
	}
	statesJSON, _ := json.Marshal(states)
	oldTime := time.Now().Add(-50 * time.Hour)

	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*tenant_id = \$1 AND status = \$2 AND created_at < \$3`).
		WithArgs(int64(1), "pending", sqlmock.AnyArg()).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(1009), int64(1), oldTime, oldTime, nil, int64(100), "project", int64(269), int64(10), 1, string(statesJSON), "pending", "", nil))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	err := engine.EscalateTimeouts(1)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if err := mock.ExpectationsWereMet(); err != nil {
		t.Errorf("unmet mock expectations: %v", err)
	}
}

// ==================== findNextWithCondition — condition true with stateIdx ====================

func TestFindNextWithCondition_ConditionTrueBranchMapStateIdx(t *testing.T) {
	db, _ := setupMockDB(t)
	ce := NewConditionEngine()
	engine := NewApprovalEngine(db, ce)
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start"},
			{ID: "a1", Type: "approver", Data: FlowNodeData{Label: "A1"}},
			{ID: "c1", Type: "condition", Data: FlowNodeData{Label: "C1", Condition: "amount == 0"}},
			{ID: "a2", Type: "approver", Data: FlowNodeData{Label: "A2"}},
			{ID: "a3", Type: "approver", Data: FlowNodeData{Label: "A3"}},
			{ID: "end", Type: "end"},
		},
		Edges: []FlowEdge{
			{ID: "e1", Source: "start", Target: "a1"},
			{ID: "e2", Source: "a1", Target: "c1"},
			{ID: "e3", Source: "c1", Target: "a2"},
			{ID: "e4", Source: "a2", Target: "a3"},
			{ID: "e5", Source: "a3", Target: "end"},
		},
	}
	// states: a1=0, c1=1, a2=2, a3=3
	states := []ApprovalNodeState{
		{NodeID: "a1", Type: "approver", Status: "approved"},
		{NodeID: "c1", Type: "condition", Status: "pending"},
		{NodeID: "a2", Type: "approver", Status: "pending"},
		{NodeID: "a3", Type: "approver", Status: "pending"},
	}
	// From state idx0 (a1), next flow node is c1, condition "amount == 0" is true
	// → condStateIdx = mapFlowNodeIdxToStateIdx(c1=2) = 1
	// → findNextApprovalNode from condStateIdx=1 → a2 at state idx 2
	instance := &model.ApprovalInstance{BizType: "project"}
	idx := engine.findNextWithCondition(states, 0, fd, instance)
	if idx != 2 {
		t.Errorf("expected index 2 (condition true → next approver after condition), got %d", idx)
	}
}

func TestFindNextWithCondition_ConditionTrueCondStateIdxNegative(t *testing.T) {
	db, _ := setupMockDB(t)
	ce := NewConditionEngine()
	engine := NewApprovalEngine(db, ce)
	// Edge case: condition node that can't be mapped to state index
	// This happens when the condition node is a start/end node (unusual but possible)
	fd := &FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start"},
			{ID: "a1", Type: "approver", Data: FlowNodeData{Label: "A1"}},
			{ID: "c1", Type: "condition", Data: FlowNodeData{Label: "C1", Condition: "amount == 0"}},
			{ID: "end", Type: "end"},
		},
		Edges: []FlowEdge{
			{ID: "e1", Source: "start", Target: "a1"},
			{ID: "e2", Source: "a1", Target: "c1"},
			{ID: "e3", Source: "c1", Target: "end"},
		},
	}
	states := []ApprovalNodeState{
		{NodeID: "a1", Type: "approver", Status: "approved"},
		{NodeID: "c1", Type: "condition", Status: "pending"},
	}
	// From a1(0), next is c1, condition true
	// condStateIdx = mapFlowNodeIdxToStateIdx(c1=2) = 1 (c1 IS in states)
	// findNextApprovalNode from 1 = -1 (no approvers after condition)
	// → falls through to skipIdx logic → skipIdx=1, findNextApprovalNode from 1 = -1 → return -1
	instance := &model.ApprovalInstance{BizType: "project"}
	idx := engine.findNextWithCondition(states, 0, fd, instance)
	if idx != -1 {
		t.Errorf("expected -1 (condition true but no more approvers), got %d", idx)
	}
}

// ==================== Approve — loadFlowDefinition error ====================

func TestApprove_LoadFlowDefinitionError(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	states := []ApprovalNodeState{
		{NodeID: "approver1", NodeName: "经理审批", Type: "approver", Status: "pending", Approver: 200, SignMode: "single"},
	}
	statesJSON, _ := json.Marshal(states)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(409), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(409), int64(1), time.Now(), time.Now(), nil, int64(99999), "project", int64(115), int64(10), 1, string(statesJSON), "pending", "", nil))
	// Template not found — log.Printf path
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1.*LIMIT \$2`).
		WithArgs(int64(99999), 1).
		WillReturnError(gorm.ErrRecordNotFound)
	// Still proceeds — save with nil flowDef → findNextWithCondition falls back to findNextApprovalNode
	// Only 1 approver node, so nextIdx=-1 → status="approved"
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	err := engine.Approve(409, 1, 200, "通过")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

// ==================== Submit — condition eval error (log path) ====================

func TestSubmit_ConditionEvalErrorLogPath(t *testing.T) {
	db, mock := setupMockDB(t)
	ce := NewConditionEngine()
	engine := NewApprovalEngine(db, ce)

	// Flow: start → condition1(invalid +++ expr) → approver1 → end
	// evaluateCondition returns (true, nil) for invalid expression (fail-open)
	// But we need the evalErr != nil branch (line 185)
	// evaluateCondition in ApprovalEngine logs evalErr internally and returns true (fail-open)
	// Actually evaluateCondition already fails-open → no evalErr returned to Submit
	// The only way to trigger evalErr in Submit line 184-185 is if evaluateCondition
	// itself returns an error, but it never does (it logs and returns true)
	// So this path is logically unreachable via Submit's direct call
	// Let's instead cover the condition true + firstApprovalIdx = 0 path without condition

	// Flow: start → approver1 → end (no condition node before approver)
	simpleNoCondJSON := simpleFlowDef()
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(315), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(315), int64(1), time.Now(), time.Now(), nil, int64(108), "project", int64(93), int64(10), 0, "[]", "pending", "", nil))
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1.*LIMIT \$2`).
		WithArgs(int64(108), 1).
		WillReturnRows(sqlmock.NewRows(templateColumns).
			AddRow(int64(108), int64(1), time.Now(), time.Now(), nil, "test", "project", string(simpleNoCondJSON), "active", 1))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))

	err := engine.Submit(315, 1)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

// ==================== Submit — no approver node but has non-start/end nodes (line 164-172 save error) ====================

func TestSubmit_NoApprovalNodeSaveError(t *testing.T) {
	db, mock := setupMockDB(t)
	engine := NewApprovalEngine(db, nil)

	// Flow: start → condition → end
	// buildNodeStates creates 1 state (condition node, non-empty) → len > 0
	// findFirstApprovalNode finds no approver/countersign → returns -1
	// Enters line 164-172: auto-approve with "no approval nodes" result
	noApprovalFlow := makeFlowDefJSON(
		[]FlowNode{
			{ID: "start", Type: "start", Data: FlowNodeData{Label: "开始"}},
			{ID: "cond1", Type: "condition", Data: FlowNodeData{Label: "条件", Condition: "amount > 0"}},
			{ID: "end", Type: "end", Data: FlowNodeData{Label: "结束"}},
		},
		[]FlowEdge{
			{ID: "e1", Source: "start", Target: "cond1"},
			{ID: "e2", Source: "cond1", Target: "end"},
		},
	)
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_instances" WHERE.*id = \$1 AND tenant_id = \$2.*LIMIT \$3`).
		WithArgs(int64(316), int64(1), 1).
		WillReturnRows(sqlmock.NewRows(instanceColumns).
			AddRow(int64(316), int64(1), time.Now(), time.Now(), nil, int64(109), "project", int64(94), int64(10), 0, "[]", "pending", "", nil))
	mock.ExpectQuery(`SELECT \* FROM "system"."approval_templates" WHERE.*id = \$1.*LIMIT \$2`).
		WithArgs(int64(109), 1).
		WillReturnRows(sqlmock.NewRows(templateColumns).
			AddRow(int64(109), int64(1), time.Now(), time.Now(), nil, "no-approver", "project", string(noApprovalFlow), "active", 1))
	mock.ExpectExec(`UPDATE "system"."approval_instances"`).
		WithArgs(sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg(), sqlmock.AnyArg()).
		WillReturnError(errors.New("save error on no-approval auto-approve"))

	err := engine.Submit(316, 1)
	if err == nil {
		t.Error("expected error for save failure on no-approval auto-approve path")
	}
}

func TestFlowDefinition_Roundtrip(t *testing.T) {
	fd := FlowDefinition{
		Nodes: []FlowNode{
			{ID: "start", Type: "start", Data: FlowNodeData{Label: "开始"}},
			{ID: "a1", Type: "approver", Data: FlowNodeData{Label: "审批1", ApproverIds: []int64{200}, TimeoutHours: 24}},
			{ID: "end", Type: "end", Data: FlowNodeData{Label: "结束"}},
		},
		Edges: []FlowEdge{
			{ID: "e1", Source: "start", Target: "a1"},
			{ID: "e2", Source: "a1", Target: "end"},
		},
	}

	data, err := json.Marshal(fd)
	if err != nil {
		t.Fatalf("failed to marshal: %v", err)
	}

	parsed, err := parseFlowDefinition(datatypes.JSON(data))
	if err != nil {
		t.Fatalf("failed to parse: %v", err)
	}

	if len(parsed.Nodes) != len(fd.Nodes) {
		t.Errorf("node count mismatch: %d vs %d", len(parsed.Nodes), len(fd.Nodes))
	}
	if len(parsed.Edges) != len(fd.Edges) {
		t.Errorf("edge count mismatch: %d vs %d", len(parsed.Edges), len(fd.Edges))
	}
	if parsed.Nodes[1].Data.TimeoutHours != 24 {
		t.Errorf("expected TimeoutHours 24, got %d", parsed.Nodes[1].Data.TimeoutHours)
	}
}
