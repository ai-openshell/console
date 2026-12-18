package models

import "strings"

// AuthConfigResponse is what the frontend reads before anything else: whether
// auth is enabled, which features are available, and what the operator told
// the dashboard about its gateway.
type AuthConfigResponse struct {
	// DefaultSandboxImage is absent unless the operator set one.
	DefaultSandboxImage *DefaultSandboxImage `json:"defaultSandboxImage,omitempty"`
	AdminRole           string               `json:"adminRole,omitempty"`
	UserRole            string               `json:"userRole,omitempty"`
	LogoutURL           string               `json:"logoutUrl,omitempty"`
	Features            FeatureFlags         `json:"features"`
	AuthDisabled        bool                 `json:"authDisabled"`
}

// DefaultSandboxImage is the image the Create sandbox form offers as the
// default, and one line about what is in it. The gateway has a default image
// of its own and no RPC that names it (GetGatewayInfo returns a status, a
// version, the compute drivers and the extensions), so the form can only show
// one that the operator states here. The form sends this image as the
// sandbox's image: what it shows is then what the sandbox runs, whatever the
// gateway's own default is. The BFF adds it to no request.
type DefaultSandboxImage struct {
	Image       string `json:"image"`
	Description string `json:"description,omitempty"`
}

// NewDefaultSandboxImage is nil for an image that is empty or only space: a
// description alone describes nothing.
func NewDefaultSandboxImage(image, description string) *DefaultSandboxImage {
	image = strings.TrimSpace(image)
	if image == "" {
		return nil
	}
	return &DefaultSandboxImage{Image: image, Description: strings.TrimSpace(description)}
}
