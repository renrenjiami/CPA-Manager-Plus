package modelprice

import (
	"context"
	"errors"
	"reflect"
	"testing"

	"github.com/seakee/cpa-manager-plus/apps/manager-server/internal/store"
)

func TestSyncScopeSkipsOnlyInvisibleFeedback(t *testing.T) {
	col := modelPriceCollection{Entries: []modelPriceSourceEntry{
		{Key: "saved-exact", Price: store.ModelPrice{Prompt: 1, Source: SyncSourceLiteLLM}},
		{Key: "vendor/gpt-latest-202601", Price: store.ModelPrice{Prompt: 2, Source: SyncSourceLiteLLM}},
		{Key: "vendor/gpt-latest-202602", Price: store.ModelPrice{Prompt: 3, Source: SyncSourceLiteLLM}},
	}}
	saved := map[string]store.ModelPrice{"saved-exact": {Prompt: 5}, "gpt-latest": {Source: "manual"}, "lost-source": {Source: SyncSourceModelsDev}}
	models := []string{"saved-exact", " gpt-latest ", "gpt-latest", "lost-source", "gpt-latest-2026", "unknown-xyz", ""}
	original := selectModelPriceCollection(col, models)
	if len(original.Candidates) == 0 {
		t.Fatal("fixture lacks candidates")
	}
	want := filterSelectionFeedback(original, saved)
	got, err := selectModelPriceCollectionForSync(context.Background(), col, models, saved)
	if err != nil || !reflect.DeepEqual(got, want) {
		t.Fatalf("unexpected selection: %#v; want %#v; err=%v", got, want, err)
	}
	if got.Prices["saved-exact"].Prompt != 1 || len(got.Candidates) == 0 || len(got.Unmatched) == 0 {
		t.Fatal("refresh or missing feedback lost")
	}
	all, err := selectModelPriceCollectionForSync(context.Background(), col, nil, saved)
	if err != nil || !reflect.DeepEqual(all, selectModelPriceCollection(col, nil)) {
		t.Fatal("unscoped sync changed")
	}
}
func TestSyncScopeStopsWhenRequestCanceled(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := selectModelPriceCollectionForSync(ctx, modelPriceCollection{}, []string{"a"}, nil); !errors.Is(err, context.Canceled) {
		t.Fatalf("error=%v", err)
	}
}
