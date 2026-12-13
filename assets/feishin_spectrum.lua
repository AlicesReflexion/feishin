-- Check the demuxed track before audio initialization, including gapless advances.
-- File-local af overrides would also roll back live EQ edits on the next track.
local attached = nil

local function has_filter()
    for _, af in ipairs(mp.get_property_native("af", {})) do
        if af.label == "feishin_spectrum" then return true end
    end
    return false
end

local function stereo_flac()
    local found = false
    for _, track in ipairs(mp.get_property_native("track-list", {})) do
        if track.type == "audio" then
            if found or track.codec ~= "flac" or track["demux-channel-count"] ~= 2 then
                return false
            end
            found = true
        end
    end
    return found
end

mp.add_hook("on_preloaded", 50, function()
    local filter = mp.get_property_native("user-data/feishin-spectrum", "")
    local wanted = type(filter) == "string" and filter ~= "" and stereo_flac()
    local present = has_filter()
    attached = nil
    if present and not wanted then
        mp.commandv("af", "remove", "@feishin_spectrum")
    elseif wanted and (present or mp.commandv("af", "add", filter)) then
        attached = filter
    end
end)

-- Feishin replaces the entire af list when applying a preset.
mp.register_script_message("set-eq", function(filters)
    if attached then
        local combined = filters == "" and attached or filters .. "," .. attached
        if mp.set_property("af", combined) then return end
        mp.msg.warn("Retrying EQ without the player bar spectrum")
    end
    if not mp.set_property("af", filters) then
        mp.msg.error("Could not apply EQ")
    else
        attached = nil
    end
end)
