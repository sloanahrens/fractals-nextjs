// Command k8s is the Pulumi program of the app on the job host's apps tenant:
// one web service, with no facility. `jobhost deploy` sets the stack's config
// and runs it against the local kind cluster. The Cloud Run program is the
// module one directory up and shares nothing with this one.
package main

import (
	"github.com/pulumi/pulumi/sdk/v3/go/pulumi"
	"github.com/pulumi/pulumi/sdk/v3/go/pulumi/config"

	"gt.local/devops/pkg/jobhost"
)

func main() {
	pulumi.Run(program)
}

func program(ctx *pulumi.Context) error {
	c := config.New(ctx, "")
	spec := jobhost.Spec{App: c.Require("app"), Env: c.Require("env"), Tenant: "apps",
		Images: []jobhost.Image{{Name: "app", Ref: c.Require("image.app")}},
		Components: []jobhost.Component{{Name: "web", Image: "app", Kind: jobhost.KindService, Port: 8080,
			HealthPath: "/api/health", Replicas: 1, CPU: "250m", Memory: "512Mi",
			Env: map[string]string{"PORT": "8080"}}}}
	result, err := jobhost.Run(ctx, spec, jobhost.KindTarget{Kubeconfig: c.Get("kubeconfig"), Context: c.Require("kubeContext")})
	if err != nil {
		return err
	}
	ctx.Export("namespace", result.Namespace)
	return nil
}
