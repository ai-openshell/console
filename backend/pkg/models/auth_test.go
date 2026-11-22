package models

import (
	"encoding/json"
	"testing"
)

func TestNewDefaultSandboxImage(t *testing.T) {
	tests := []struct {
		name        string
		image       string
		description string
		want        *DefaultSandboxImage
	}{
		{name: "unset", want: nil},
		{name: "only space", image: "  ", description: "Ubuntu", want: nil},
		{name: "a description alone describes nothing", description: "Ubuntu", want: nil},
		{name: "image alone", image: "registry.example.com/base:1", want: &DefaultSandboxImage{Image: "registry.example.com/base:1"}},
		{
			name:        "trimmed",
			image:       " registry.example.com/base:1 ",
			description: " Ubuntu with git ",
			want:        &DefaultSandboxImage{Image: "registry.example.com/base:1", Description: "Ubuntu with git"},
		},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			got := NewDefaultSandboxImage(tc.image, tc.description)
			if (got == nil) != (tc.want == nil) || (got != nil && *got != *tc.want) {
				t.Fatalf("got %+v, want %+v", got, tc.want)
			}
		})
	}
}

// The form reads an absent field as "the gateway decides", so an unset image
// must not travel as an empty object.
func TestAuthConfigResponseOmitsAnUnsetDefaultImage(t *testing.T) {
	raw, err := json.Marshal(AuthConfigResponse{})
	if err != nil {
		t.Fatal(err)
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil {
		t.Fatal(err)
	}
	if _, ok := fields["defaultSandboxImage"]; ok {
		t.Fatalf("defaultSandboxImage is present in %s", raw)
	}
}
