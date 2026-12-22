# Home Assistant and other programs

[Deutsch](../de/home-assistant.md) · [Back to overview](../../README.md)

With an access key another program can read, create, change and delete tasks, projects and labels in your name. It cannot reach accounts, devices or administration.

## Creating a key

Go to Settings → Access keys (web, Linux and Android) and enter a name and your password. With “Read only” the key cannot create, change or delete anything; that is enough for a display. The key is shown only once. You can revoke it in the same place; the program loses access at once. Changing your password invalidates all your keys.

The key sees what you see, including shared projects. If tasks should not be created under your name, have an admin create a separate account and share the projects with it.

## Home Assistant

In `secrets.yaml`, with the word `Bearer` in front:

```yaml
mantado_auth: Bearer YOUR_KEY
```

In `configuration.yaml`. If it already has `rest_command:` or `sensor:`, add the entries below them:

```yaml
rest_command:
  mantado_new_task:
    url: https://mantado.example.org/api/v1/tasks
    method: post
    content_type: application/json
    headers:
      Authorization: !secret mantado_auth
    payload: >-
      {{ {"title": title, "due_date": due | default(none)} | to_json }}

sensor:
  - platform: rest
    name: Mantado open today
    unique_id: mantado_open_today
    resource_template: >-
      https://mantado.example.org/api/v1/tasks?include_done=false&due_to={{ now().date() }}
    headers:
      Authorization: !secret mantado_auth
    value_template: "{{ value_json | count }}"
    state_class: measurement
    scan_interval: 300
```

If you only want to show the number, leave out `rest_command` and use a read-only key.

Then check the configuration and restart Home Assistant. The sensor counts all visible open tasks that are due today or overdue. To create a task from an automation, for example when the washing machine is done, use this action:

```yaml
action: rest_command.mantado_new_task
data:
  title: Hang up the laundry
  due: "{{ now().date() }}"
```

Without `due` the task goes to the inbox.

## Other programs

The interface is at `https://mantado.example.org/api/v1`. Every request needs the header `Authorization: Bearer YOUR_KEY`. To try it:

```bash
curl -H "Authorization: Bearer YOUR_KEY" "https://mantado.example.org/api/v1/tasks?include_done=false"
```

Available are `GET /me` and everything under `/tasks`, `/topics` (projects) and `/labels`. Fields and responses are described in [openapi.yaml](../../packages/api-spec/openapi.yaml).
