# The OpenShell gateway image with the Docker compute driver beside it, for the
# compat stack (docker-compose.e2e.yml) and the local stack (deploy/dev). Both
# build it from the gateway image they run; nothing publishes it.
#
# The gateway starts openshell-driver-docker as a subprocess and does not start
# without it. From 0.1.13 its image ships no compute driver, and no release
# publishes one: the Docker driver moved to ai-openshell/desktop
# (ai-openshell/openshell#6463), which has no releases yet. Until upstream ships
# the drivers again (ai-openshell/openshell#6042), this takes the driver from
# the 0.1.12 gateway image, the last release that carried one, which is the
# stopgap upstream gives in ai-openshell/openshell#6705. Both speak version 1
# of the driver launch protocol. Delete this file, and the build entries that
# use it, once a release ships a Docker driver again.
#
# The driver goes next to the gateway binary, the last place the gateway looks
# for it. A gateway image with a driver of its own (0.1.10 to 0.1.12) keeps
# running that one, and the releases before them, which link the Docker driver
# in, never look.
ARG GATEWAY_IMAGE
ARG DOCKER_DRIVER_IMAGE=quay.io/ai-openshell/gateway:0.1.12@sha256:c171c95261db6e0d9e245057f21b70896ac9c435d2bc383415914ee72fab3a8c

FROM ${DOCKER_DRIVER_IMAGE} AS docker-driver

FROM ${GATEWAY_IMAGE}
ARG GATEWAY_IMAGE
# The gateway image this was built from; scripts/dev-env.sh reads the release
# from it.
LABEL org.opencontainers.image.base.name="${GATEWAY_IMAGE}"
COPY --from=docker-driver /usr/libexec/openshell/openshell-driver-docker /usr/local/bin/openshell-driver-docker
