package main

import (
	"context"
	"os"
	"strings"
	"sync"
	"testing"

	"github.com/pulumi/pulumi/sdk/v3/go/common/resource"
	"github.com/pulumi/pulumi/sdk/v3/go/pulumi"
	"gopkg.in/yaml.v3"
)

const (
	project   = "fractals-nextjs"
	imagePath = "forgejo:3000/bot-registry/fractals-nextjs/app@sha256:"
)

// monitor records the Deployments the program creates. The transform methods
// let the library register its deploy policy; nothing here runs it.
type monitor struct {
	mu          sync.Mutex
	deployments []map[string]any
}

func (m *monitor) RegisterTransform(pulumi.ResourceTransform)     {}
func (m *monitor) RegisterInvokeTransform(pulumi.InvokeTransform) {}
func (m *monitor) Call(pulumi.MockCallArgs) (resource.PropertyMap, error) {
	return resource.PropertyMap{}, nil
}

func (m *monitor) NewResource(args pulumi.MockResourceArgs) (string, resource.PropertyMap, error) {
	if args.TypeToken == "kubernetes:apps/v1:Deployment" {
		m.mu.Lock()
		defer m.mu.Unlock()
		m.deployments = append(m.deployments, args.Inputs.Mappable())
	}
	return args.Name + "-id", args.Inputs, nil
}

// stackFile is the committed kind stack config that `jobhost deploy` reads.
func stackFile(t *testing.T) map[string]string {
	t.Helper()
	raw, err := os.ReadFile("Pulumi.kind.yaml")
	if err != nil {
		t.Fatal(err)
	}
	var file struct {
		Config map[string]string `yaml:"config"`
	}
	if err := yaml.Unmarshal(raw, &file); err != nil {
		t.Fatal(err)
	}
	return file.Config
}

func TestStackFileNamesTheAppAndItsImage(t *testing.T) {
	t.Parallel()
	cfg := stackFile(t)
	if got := cfg[project+":app"]; got != project {
		t.Errorf("app = %q, want %q", got, project)
	}
	if got := cfg[project+":image.app"]; got != imagePath+strings.Repeat("0", 64) {
		t.Errorf("image.app = %q, want the placeholder digest under %s", got, imagePath)
	}
}

func TestProgramDeploysTheWebService(t *testing.T) {
	t.Parallel()
	cfg := stackFile(t)
	image := imagePath + strings.Repeat("a", 64)
	cfg[project+":image.app"], cfg[project+":env"], cfg[project+":kubeContext"] = image, "local", "kind-gt-local"
	m := &monitor{}
	ctx, err := pulumi.NewContext(context.Background(), pulumi.RunInfo{Project: project, Stack: "kind", Config: cfg, Mocks: m})
	if err != nil {
		t.Fatal(err)
	}
	if err := pulumi.RunWithContext(ctx, program); err != nil {
		t.Fatal(err)
	}
	if len(m.deployments) != 1 {
		t.Fatalf("deployments = %d, want 1", len(m.deployments))
	}
	pod := m.deployments[0]["spec"].(map[string]any)["template"].(map[string]any)["spec"].(map[string]any)
	container := pod["containers"].([]any)[0].(map[string]any)
	if container["image"] != image {
		t.Errorf("image = %v, want %s", container["image"], image)
	}
	port := container["ports"].([]any)[0].(map[string]any)["containerPort"]
	if port != float64(8080) {
		t.Errorf("containerPort = %v, want 8080", port)
	}
	probe := container["readinessProbe"].(map[string]any)["httpGet"].(map[string]any)
	if probe["path"] != "/api/health" {
		t.Errorf("health path = %v, want /api/health", probe["path"])
	}
}
