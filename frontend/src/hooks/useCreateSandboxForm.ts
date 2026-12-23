import { useCallback, useMemo, useRef, useState } from 'react';

import { COMMUNITY_REGISTRY } from '../constants';
import { usePolicyText } from './usePolicyText';
import { useSandboxLaunchOptions } from './useSandboxLaunchOptions';
import {
  freeRuleName,
  initialPolicy,
  pathInvalidReason,
  pathsOf,
  policyExtras,
  rulesOf,
  withPaths,
  withRules,
  type PathAccess,
} from '../components/policy/policyBuilder';
import { policyToText } from '../utils/policyFile';
import {
  parseDriverConfig,
  rowsToRecord,
  type KeyValueRow,
} from '../utils/sandboxOptions';
import type {
  CreateSandboxFromTemplateRequest,
  CreateSandboxRequest,
  NetworkPolicyRule,
  SandboxPolicy,
} from '../types';

export type InitialSandboxFields = Partial<
  Pick<
    CreateSandboxRequest,
    'image' | 'policy' | 'providers' | 'labels' | 'annotations'
  >
> & { templateName?: string };

export const resolveImage = (input: string): string => {
  const trimmed = input.trim();
  if (trimmed && !trimmed.includes('/') && !trimmed.includes(':')) {
    return `${COMMUNITY_REGISTRY}/${trimmed}:latest`;
  }
  return trimmed;
};

// Why a form whose policy file was emptied cannot be sent. A policy is the one
// thing a sandbox cannot be created without, and an empty text, or one that
// is only space, is not one.
export const POLICY_REQUIRED =
  'A policy is required. Write one in the policy file, or load one from a file.';

// Labels written as `team=ml, kind=agent`, as the template forms take them.
export const parseLabels = (raw: string): Record<string, string> | null => {
  const labels: Record<string, string> = {};
  const trimmed = raw.trim();
  if (!trimmed) {
    return labels;
  }
  for (const pair of trimmed.split(',')) {
    const [key, ...rest] = pair.split('=');
    if (!key?.trim() || rest.length === 0 || !rest.join('=').trim()) {
      return null;
    }
    labels[key.trim()] = rest.join('=').trim();
  }
  return labels;
};

// What a sandbox starts from: where its image comes from, and with a template
// its environment and resources too. It is one choice because the gateway
// takes one or the other: a create names an image (or none, for the gateway's
// default), or it names a template, which then holds the whole workload.
export type StartFrom =
  { kind: 'default' } | { kind: 'template'; name: string } | { kind: 'image' };

// Why "An image of my own" without an image cannot be sent.
export const IMAGE_REQUIRED = 'Enter an image, or start from the default.';

// The policy as the file shows it to start with: the YAML a person would
// pass to `openshell sandbox create --policy`.
const initialPolicyText = (initial?: InitialSandboxFields): string =>
  policyToText(initial?.policy ?? initialPolicy(), 'yaml').text ?? '';

type CreateSandboxFormOptions = {
  initial?: InitialSandboxFields;
  // The image the operator stated as the default (DEFAULT_SANDBOX_IMAGE). It
  // is sent as the sandbox's image, so that what the form shows is what the
  // sandbox runs. Without one, no image is sent and the gateway decides.
  defaultImage?: string;
};

export const useCreateSandboxForm = ({
  defaultImage = '',
  initial,
}: CreateSandboxFormOptions = {}) => {
  const [name, setName] = useState('');
  const [startFrom, setStartFrom] = useState<StartFrom>(
    initial?.templateName
      ? { kind: 'template', name: initial.templateName }
      : initial?.image
        ? { kind: 'image' }
        : { kind: 'default' },
  );
  const isFromTemplate = startFrom.kind === 'template';
  // The image typed for "An image of my own". It is kept while another start
  // is chosen, so that coming back finds it.
  const [image, setImage] = useState(initial?.image ?? '');
  const [gpuCount, setGpuCount] = useState('');
  const [cpu, setCpu] = useState('');
  const [memory, setMemory] = useState('');
  const [selectedProviders, setSelectedProviders] = useState<string[]>(
    initial?.providers ?? [],
  );

  // The policy is held once, as the text of its file. The form's fields are
  // views of parts of it: each reads its part from the policy the text reads
  // as, and writes the policy back as text with that part changed. A field
  // the form does not have is never touched, so an edit made in the file
  // stays whatever the form does afterwards, and the form and the file can
  // never disagree.
  const [policyText, setPolicyText] = useState(() =>
    initialPolicyText(initial),
  );
  const reading = usePolicyText(policyText);
  // While the file does not read as a policy (it is being typed), the form
  // shows the last policy it did read as, and cannot change it.
  const lastPolicy = useRef<SandboxPolicy>(reading.parsed ?? initialPolicy());
  if (reading.parsed) {
    lastPolicy.current = reading.parsed;
  }
  const policy = reading.parsed ?? lastPolicy.current;
  const policyError = policyText.trim() ? reading.error : POLICY_REQUIRED;
  const canEditPolicy = reading.parsed !== null;
  const policyFormat = reading.format;

  const editPolicy = useCallback(
    (change: (current: SandboxPolicy) => SandboxPolicy) => {
      if (!reading.parsed) return;
      const next = change(reading.parsed);
      // In the format the file is in. A policy the YAML file cannot say
      // (the gateway's own marks on an endpoint) is written as JSON.
      const text =
        policyToText(next, policyFormat).text ??
        policyToText(next, 'json').text;
      if (text !== undefined) setPolicyText(text);
    },
    [reading.parsed, policyFormat],
  );

  const rules = rulesOf(policy);
  const readOnly = pathsOf(policy, 'readOnly');
  const readWrite = pathsOf(policy, 'readWrite');
  const extras = useMemo(() => policyExtras(policy), [policy]);

  const addRule = useCallback(
    (ruleName: string, rule: NetworkPolicyRule) =>
      editPolicy((current) => {
        const existing = rulesOf(current);
        return withRules(current, {
          ...existing,
          [freeRuleName(existing, ruleName)]: rule,
        });
      }),
    [editPolicy],
  );

  const replaceRule = useCallback(
    (ruleName: string, rule: NetworkPolicyRule) =>
      editPolicy((current) =>
        withRules(current, { ...rulesOf(current), [ruleName]: rule }),
      ),
    [editPolicy],
  );

  const removeRule = useCallback(
    (ruleName: string) =>
      editPolicy((current) => {
        const next = { ...rulesOf(current) };
        delete next[ruleName];
        return withRules(current, next);
      }),
    [editPolicy],
  );

  const setPaths = useCallback(
    (access: PathAccess, paths: string[]) =>
      editPolicy((current) => withPaths(current, access, paths)),
    [editPolicy],
  );

  const resetPolicy = useCallback(
    () => setPolicyText(initialPolicyText(initial)),
    [initial],
  );

  // Run and resources. All of them are optional, and a form that leaves them
  // alone sends the request it always sent.
  const [envRows, setEnvRows] = useState<KeyValueRow[]>([]);
  const [labelRows, setLabelRows] = useState<KeyValueRow[]>(
    Object.entries(initial?.labels ?? {}).map(([key, value]) => ({
      key,
      value,
    })),
  );
  const [annotationRows, setAnnotationRows] = useState<KeyValueRow[]>(
    Object.entries(initial?.annotations ?? {}).map(([key, value]) => ({
      key,
      value,
    })),
  );
  const [logLevel, setLogLevel] = useState('');
  const [runtimeClassName, setRuntimeClassName] = useState('');
  const [driverConfigText, setDriverConfigText] = useState('');
  const [isAdvancedExpanded, setAdvancedExpanded] = useState(false);
  const launch = useSandboxLaunchOptions();

  const gpuInvalid = gpuCount !== '' && !/^[0-9]+$/.test(gpuCount);
  const resolvedImage = image ? resolveImage(image) : '';
  const isResolved = image && resolvedImage !== image.trim();
  // The image the create names: none for the gateway's own default, and none
  // with a template, which holds its own.
  const sentImage =
    startFrom.kind === 'image'
      ? resolvedImage
      : startFrom.kind === 'default'
        ? defaultImage.trim()
        : '';
  const imageError =
    startFrom.kind === 'image' && !resolvedImage ? IMAGE_REQUIRED : undefined;

  const { record: environment, error: envError } = useMemo(
    () => rowsToRecord(envRows),
    [envRows],
  );
  const { record: labels, error: labelsError } = useMemo(
    () => rowsToRecord(labelRows),
    [labelRows],
  );
  const { record: annotations, error: annotationsError } = useMemo(
    () => rowsToRecord(annotationRows),
    [annotationRows],
  );
  const { value: driverConfig, error: driverConfigError } = useMemo(
    () => parseDriverConfig(driverConfigText),
    [driverConfigText],
  );

  // Which step holds a field to correct, so the wizard can mark it and the
  // review can say where to go. With a template the environment, the
  // resources and the platform options are the template's: the form does not
  // show its own, so what they hold is neither sent nor in the way.
  const hasBasicsError = Boolean(imageError);
  const hasRunError = (!isFromTemplate && Boolean(envError)) || !launch.isValid;
  const hasAdvancedError = Boolean(
    labelsError || annotationsError || (!isFromTemplate && driverConfigError),
  );
  const hasResourcesError = (!isFromTemplate && gpuInvalid) || hasAdvancedError;
  const hasFilesError = [...readWrite, ...readOnly].some((path) =>
    pathInvalidReason(path),
  );

  const isValid =
    !policyError &&
    canEditPolicy &&
    !hasBasicsError &&
    !hasFilesError &&
    !hasRunError &&
    !hasResourcesError;

  const toggleProvider = useCallback(
    (providerName: string, checked: boolean) => {
      setSelectedProviders((current) =>
        checked
          ? current.includes(providerName)
            ? current
            : [...current, providerName]
          : current.filter((item) => item !== providerName),
      );
    },
    [],
  );

  const resetLaunch = launch.reset;
  const reset = useCallback(() => {
    setName('');
    setStartFrom(
      initial?.templateName
        ? { kind: 'template', name: initial.templateName }
        : initial?.image
          ? { kind: 'image' }
          : { kind: 'default' },
    );
    setImage(initial?.image ?? '');
    setGpuCount('');
    setCpu('');
    setMemory('');
    setSelectedProviders(initial?.providers ?? []);
    setEnvRows([]);
    setLabelRows(
      Object.entries(initial?.labels ?? {}).map(([key, value]) => ({
        key,
        value,
      })),
    );
    setAnnotationRows(
      Object.entries(initial?.annotations ?? {}).map(([key, value]) => ({
        key,
        value,
      })),
    );
    setLogLevel('');
    setRuntimeClassName('');
    setDriverConfigText('');
    setAdvancedExpanded(false);
    resetLaunch();
    resetPolicy();
  }, [initial, resetPolicy, resetLaunch]);

  const launchPayload = launch.payload;
  const parsedPolicy = reading.parsed;
  // The create that names an image, or none. Null with a template chosen:
  // that is buildTemplatePayload's.
  const buildPayload = useCallback((): CreateSandboxRequest | null => {
    if (!isValid || !parsedPolicy || isFromTemplate) {
      return null;
    }
    return {
      name: name || undefined,
      image: sentImage || undefined,
      policy: parsedPolicy,
      labels: Object.keys(labels).length > 0 ? labels : undefined,
      providers: selectedProviders.length > 0 ? selectedProviders : undefined,
      gpuCount: gpuCount ? Number(gpuCount) : undefined,
      cpu: cpu || undefined,
      memory: memory || undefined,
      environment:
        Object.keys(environment).length > 0 ? environment : undefined,
      annotations:
        Object.keys(annotations).length > 0 ? annotations : undefined,
      logLevel: logLevel || undefined,
      runtimeClassName: runtimeClassName.trim() || undefined,
      driverConfig,
      ...launchPayload,
    };
  }, [
    isValid,
    parsedPolicy,
    isFromTemplate,
    labels,
    name,
    sentImage,
    selectedProviders,
    gpuCount,
    cpu,
    memory,
    environment,
    annotations,
    logLevel,
    runtimeClassName,
    driverConfig,
    launchPayload,
  ]);

  // The create from a template: the template holds the image, the environment
  // and the resources, and the request only what a template has no place for.
  const templateName = startFrom.kind === 'template' ? startFrom.name : '';
  const buildTemplatePayload =
    useCallback((): CreateSandboxFromTemplateRequest | null => {
      if (!isValid || !parsedPolicy || !templateName) {
        return null;
      }
      return {
        name: name || undefined,
        templateName,
        policy: parsedPolicy,
        labels: Object.keys(labels).length > 0 ? labels : undefined,
        annotations:
          Object.keys(annotations).length > 0 ? annotations : undefined,
        providers: selectedProviders.length > 0 ? selectedProviders : undefined,
        ...launchPayload,
      };
    }, [
      isValid,
      parsedPolicy,
      templateName,
      name,
      labels,
      annotations,
      selectedProviders,
      launchPayload,
    ]);

  return {
    name,
    setName,
    startFrom,
    setStartFrom,
    isFromTemplate,
    image,
    setImage,
    resolvedImage,
    isResolved,
    sentImage,
    imageError,
    hasBasicsError,
    selectedProviders,
    setSelectedProviders,
    toggleProvider,
    // The policy, its file and the views of it.
    policy,
    policyText,
    setPolicyText,
    policyReading: reading,
    policyError,
    canEditPolicy,
    extras,
    rules,
    addRule,
    replaceRule,
    removeRule,
    readOnly,
    readWrite,
    setPaths,
    hasFilesError,
    resetPolicy,
    // Run.
    launch,
    envRows,
    setEnvRows,
    envError,
    hasRunError,
    // Resources.
    gpuCount,
    setGpuCount,
    gpuInvalid,
    cpu,
    setCpu,
    memory,
    setMemory,
    labelRows,
    setLabelRows,
    labelsError,
    annotationRows,
    setAnnotationRows,
    annotationsError,
    logLevel,
    setLogLevel,
    runtimeClassName,
    setRuntimeClassName,
    driverConfigText,
    setDriverConfigText,
    driverConfigError,
    isAdvancedExpanded,
    setAdvancedExpanded,
    hasAdvancedError,
    hasResourcesError,
    isValid,
    reset,
    buildPayload,
    buildTemplatePayload,
  };
};

export type CreateSandboxForm = ReturnType<typeof useCreateSandboxForm>;
